/*
 * AquaScout — ESP32 Autonomous & Manual Water-Monitoring Boat Firmware
 *
 * Libraries required (Arduino Library Manager / PlatformIO):
 *   - WebSockets by Markus Sattler (WebSocketsClient)
 *   - ArduinoJson (v7+)
 *   - OneWire & DallasTemperature (for DS18B20 water temperature probe)
 *   - TinyGPSPlus (if HAS_GPS == true)
 *   - Adafruit_HMC5883_U / QMC5883LCompass (if HAS_COMPASS_IMU == true)
 */

#include <WiFi.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include <OneWire.h>
#include <DallasTemperature.h>

// ===================== CONFIGURATION =====================
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASS     = "YOUR_WIFI_PASSWORD";
const char* BACKEND_HOST  = "192.168.1.100"; // Host running FastAPI backend
const uint16_t BACKEND_PORT = 8000;
const char* BACKEND_PATH  = "/ws/esp32";

// Hardware capability flags — set true ONLY when physical modules are wired
#define HAS_GPS             false
#define HAS_COMPASS_IMU     false
#define HAS_PH_SENSOR       false
#define TURBIDITY_CALIBRATED false

// Failsafe timeout: stop motors if no comms from ground station
const unsigned long FAILSAFE_TIMEOUT_MS = 5000;
const unsigned long TELEMETRY_INTERVAL_MS = 250;

// ===================== PIN DEFINITIONS =====================
// Left DC Motor (L298N / TB6612FNG)
const int PIN_MOTOR_L_PWM = 25;
const int PIN_MOTOR_L_IN1 = 26;
const int PIN_MOTOR_L_IN2 = 27;

// Right DC Motor
const int PIN_MOTOR_R_PWM = 32;
const int PIN_MOTOR_R_IN1 = 33;
const int PIN_MOTOR_R_IN2 = 14;

// Sensors
const int PIN_TEMP_ONEWIRE = 4;   // DS18B20
const int PIN_TURBIDITY    = 34;  // Analog ADC1
const int PIN_TDS          = 35;  // Analog ADC1
const int PIN_PH_ADC       = 39;  // Analog pH probe (when HAS_PH_SENSOR == true)
const int PIN_BATTERY_ADC  = 36;  // Voltage divider (e.g. 100k / 27k for 3S LiPo)

// ===================== GLOBALS =====================
WebSocketsClient webSocket;
OneWire oneWire(PIN_TEMP_ONEWIRE);
DallasTemperature tempSensor(&oneWire);

int motorLeftSpeed = 0;   // -100 to 100
int motorRightSpeed = 0;  // -100 to 100
String boatStatus = "IDLE";
String movementStatus = "Ready";
bool emergencyStopActive = false;

unsigned long lastCommandMs = 0;
unsigned long lastTelemetryMs = 0;

// ===================== MOTOR CONTROL =====================
void applyMotorChannel(int pwmPin, int in1Pin, int in2Pin, int speedPct) {
  speedPct = constrain(speedPct, -100, 100);
  int duty = map(abs(speedPct), 0, 100, 0, 255);

  if (speedPct > 0) {
    digitalWrite(in1Pin, HIGH);
    digitalWrite(in2Pin, LOW);
    analogWrite(pwmPin, duty);
  } else if (speedPct < 0) {
    digitalWrite(in1Pin, LOW);
    digitalWrite(in2Pin, HIGH);
    analogWrite(pwmPin, duty);
  } else {
    digitalWrite(in1Pin, LOW);
    digitalWrite(in2Pin, LOW);
    analogWrite(pwmPin, 0);
  }
}

void setDifferentialMotors(int leftPct, int rightPct) {
  if (emergencyStopActive) {
    leftPct = 0;
    rightPct = 0;
  }
  motorLeftSpeed = constrain(leftPct, -100, 100);
  motorRightSpeed = constrain(rightPct, -100, 100);
  applyMotorChannel(PIN_MOTOR_L_PWM, PIN_MOTOR_L_IN1, PIN_MOTOR_L_IN2, motorLeftSpeed);
  applyMotorChannel(PIN_MOTOR_R_PWM, PIN_MOTOR_R_IN1, PIN_MOTOR_R_IN2, motorRightSpeed);
}

void stopMotors(const char* reason) {
  setDifferentialMotors(0, 0);
  if (!emergencyStopActive) {
    boatStatus = "IDLE";
    movementStatus = reason;
  }
}

void handleJsonCommand(const char* payload) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload);
  if (err) return;

  lastCommandMs = millis();
  String cmd = doc["command"] | "";
  cmd.toUpperCase();

  if (cmd == "EMERGENCY_STOP") {
    emergencyStopActive = true;
    setDifferentialMotors(0, 0);
    boatStatus = "EMERGENCY_STOP";
    movementStatus = "EMERGENCY STOP ACTIVE";
    return;
  }

  if (cmd == "CLEAR_ESTOP") {
    emergencyStopActive = false;
    boatStatus = "IDLE";
    movementStatus = "E-Stop Cleared";
    return;
  }

  if (emergencyStopActive) return;

  if (cmd == "STOP") {
    stopMotors("Stopped");
    return;
  }

  if (cmd == "MOVE") {
    String dir = doc["direction"] | "STOP";
    dir.toUpperCase();
    int speed = constrain((int)(doc["speed"] | 60), 0, 100);

    if (dir == "FORWARD") {
      setDifferentialMotors(speed, speed);
      boatStatus = "MOVING";
      movementStatus = "Forward";
    } else if (dir == "BACKWARD") {
      setDifferentialMotors(-speed, -speed);
      boatStatus = "MOVING";
      movementStatus = "Backward";
    } else if (dir == "LEFT") {
      setDifferentialMotors(-(int)(speed * 0.55), speed);
      boatStatus = "MOVING";
      movementStatus = "Turning Left";
    } else if (dir == "RIGHT") {
      setDifferentialMotors(speed, -(int)(speed * 0.55));
      boatStatus = "MOVING";
      movementStatus = "Turning Right";
    } else {
      stopMotors("Neutral");
    }
  }
}

// ===================== SENSOR READINGS =====================
float readBatteryVoltage() {
  int raw = analogRead(PIN_BATTERY_ADC);
  float vOut = (raw / 4095.0f) * 3.3f;
  // Example divider factor 4.70 for 100k / 27k
  return vOut * 4.70f;
}

float readTurbidityNTU() {
  int raw = analogRead(PIN_TURBIDITY);
  float voltage = (raw / 4095.0f) * 3.3f;
  // Standard analog turbidity curve approximation (requires 2-point NTU calibration)
  float ntu = max(0.0f, (3.3f - voltage) * 100.0f);
  return ntu;
}

float readTdsPpm(float tempC) {
  int raw = analogRead(PIN_TDS);
  float voltage = (raw / 4095.0f) * 3.3f;
  float compensationCoeff = 1.0f + 0.02f * (tempC - 25.0f);
  float compVoltage = voltage / compensationCoeff;
  float tds = (133.42f * pow(compVoltage, 3) - 255.86f * pow(compVoltage, 2) + 857.39f * compVoltage) * 0.5f;
  return max(0.0f, tds);
}

void sendTelemetry() {
  tempSensor.requestTemperatures();
  float tempC = tempSensor.getTempCByIndex(0);
  bool tempOk = (tempC != DEVICE_DISCONNECTED_C && tempC > -50.0f && tempC < 85.0f);
  float refTemp = tempOk ? tempC : 25.0f;

  JsonDocument doc;
  doc["boat_status"] = boatStatus;
  doc["movement_status"] = movementStatus;
  doc["motor_left"] = motorLeftSpeed;
  doc["motor_right"] = motorRightSpeed;
  doc["battery_voltage"] = round(readBatteryVoltage() * 100.0f) / 100.0f;
  doc["emergency_stop_active"] = emergencyStopActive;
  doc["connection_status"] = "CONNECTED";

  doc["gps_installed"] = HAS_GPS;
  doc["heading_installed"] = HAS_COMPASS_IMU;
  // Only populate latitude/longitude/heading when HAS_GPS / HAS_COMPASS_IMU are true

  JsonObject sensors = doc["sensors"].to<JsonObject>();
  sensors["sensors_connected"] = tempOk;
  if (tempOk) sensors["temperature"] = round(tempC * 100.0f) / 100.0f;
  sensors["turbidity"] = round(readTurbidityNTU() * 100.0f) / 100.0f;
  sensors["turbidity_calibrated"] = TURBIDITY_CALIBRATED;
  sensors["tds"] = round(readTdsPpm(refTemp) * 10.0f) / 10.0f;
  sensors["ph_installed"] = HAS_PH_SENSOR;
  if (HAS_PH_SENSOR) {
    float phV = (analogRead(PIN_PH_ADC) / 4095.0f) * 3.3f;
    sensors["ph"] = round((7.0f + (1.65f - phV) * 3.5f) * 100.0f) / 100.0f;
  }

  String out;
  serializeJson(doc, out);
  webSocket.sendTXT(out);
}

// ===================== WEBSOCKET EVENTS =====================
void onWebSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      Serial.println("[WS] Connected to AquaScout Backend");
      lastCommandMs = millis();
      break;
    case WStype_DISCONNECTED:
      Serial.println("[WS] Disconnected — engaging motor failsafe");
      stopMotors("WS Disconnected Failsafe");
      break;
    case WStype_TEXT:
      handleJsonCommand((const char*)payload);
      break;
    default:
      break;
  }
}

void setup() {
  Serial.begin(115200);

  pinMode(PIN_MOTOR_L_PWM, OUTPUT);
  pinMode(PIN_MOTOR_L_IN1, OUTPUT);
  pinMode(PIN_MOTOR_L_IN2, OUTPUT);
  pinMode(PIN_MOTOR_R_PWM, OUTPUT);
  pinMode(PIN_MOTOR_R_IN1, OUTPUT);
  pinMode(PIN_MOTOR_R_IN2, OUTPUT);
  stopMotors("Boot");

  tempSensor.begin();

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println("\nWiFi Connected: " + WiFi.localIP().toString());

  webSocket.begin(BACKEND_HOST, BACKEND_PORT, BACKEND_PATH);
  webSocket.onEvent(onWebSocketEvent);
  webSocket.setReconnectInterval(2500);
}

void loop() {
  webSocket.loop();

  // Communication-loss failsafe watchdog
  if ((motorLeftSpeed != 0 || motorRightSpeed != 0) &&
      (millis() - lastCommandMs > FAILSAFE_TIMEOUT_MS)) {
    stopMotors("Comms Loss Failsafe");
  }

  if (millis() - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = millis();
    if (webSocket.isConnected()) {
      sendTelemetry();
    }
  }
}
