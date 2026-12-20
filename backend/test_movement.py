import unittest

from hardware_bridge import HardwareBridge
from models import BoatStatus, LatLng, MoveDirection, ThresholdSettings, Waypoint
from simulation import BoatSimulator


POWAI_BOUNDARY = [
    LatLng(lat=19.1279, lng=72.9035),
    LatLng(lat=19.1281, lng=72.9062),
    LatLng(lat=19.1267, lng=72.9073),
    LatLng(lat=19.1251, lng=72.9068),
    LatLng(lat=19.1249, lng=72.9041),
    LatLng(lat=19.1262, lng=72.9031),
]


class TestBoatMovementEngine(unittest.TestCase):
    def setUp(self) -> None:
        self.sim = BoatSimulator(19.1265, 72.9052)
        self.thresholds = ThresholdSettings()

    def _advance(self, seconds: float = 0.6, dt: float = 0.1) -> None:
        steps = int(seconds / dt)
        for _ in range(steps):
            self.sim.step(dt, POWAI_BOUNDARY, self.thresholds)

    def test_forward_movement_updates_gps_and_distance(self) -> None:
        lat0, lng0 = self.sim.lat, self.sim.lng
        self.sim.set_manual_move(MoveDirection.FORWARD, 60)
        self._advance(0.8)
        self.assertEqual(self.sim.motor_left, 60)
        self.assertEqual(self.sim.motor_right, 60)
        self.assertGreater(self.sim.speed_mps, 1.0)
        self.assertGreater(self.sim.distance_travelled_m, 0.5)
        self.assertNotEqual((self.sim.lat, self.sim.lng), (lat0, lng0))

    def test_reverse_movement(self) -> None:
        self.sim.heading = 0.0
        lat0 = self.sim.lat
        self.sim.set_manual_move(MoveDirection.BACKWARD, 60)
        self._advance(0.8)
        self.assertEqual(self.sim.motor_left, -60)
        self.assertEqual(self.sim.motor_right, -60)
        self.assertLess(self.sim.lat, lat0)

    def test_left_and_right_rotation(self) -> None:
        self.sim.heading = 90.0
        self.sim.set_manual_move(MoveDirection.LEFT, 70)
        self._advance(0.6)
        self.assertLess(self.sim.heading, 90.0)
        self.assertLess(self.sim.motor_left, self.sim.motor_right)

        h_mid = self.sim.heading
        self.sim.set_manual_move(MoveDirection.RIGHT, 70)
        self._advance(0.8)
        self.assertGreater(self.sim.heading, h_mid)
        self.assertGreater(self.sim.motor_left, self.sim.motor_right)

    def test_throttle_controls_speed(self) -> None:
        self.sim.set_manual_move(MoveDirection.FORWARD, 25)
        self._advance(0.6)
        speed_25 = self.sim.speed_mps

        self.sim.set_manual_move(MoveDirection.FORWARD, 100)
        self._advance(0.8)
        speed_100 = self.sim.speed_mps
        self.assertGreater(speed_100, speed_25)

    def test_stop_and_emergency_stop(self) -> None:
        self.sim.set_manual_move(MoveDirection.FORWARD, 80)
        self._advance(0.6)
        self.sim.trigger_emergency_stop()
        self.assertTrue(self.sim.emergency_stop_active)
        self.assertEqual(self.sim.motor_left, 0)
        self.assertEqual(self.sim.motor_right, 0)
        self.assertEqual(self.sim.speed_mps, 0.0)
        self.assertEqual(self.sim.boat_status, BoatStatus.EMERGENCY_STOP)

        # Cannot move while E-Stop active
        self.sim.set_manual_move(MoveDirection.FORWARD, 80)
        self._advance(0.3)
        self.assertEqual(self.sim.motor_left, 0)

        self.sim.clear_emergency_stop()
        self.assertFalse(self.sim.emergency_stop_active)

    def test_autonomous_waypoint_navigation(self) -> None:
        wps = [
            Waypoint(id="w1", lat=19.1266, lng=72.9053, label="WP-1", order=0),
            Waypoint(id="w2", lat=19.1268, lng=72.9055, label="WP-2", order=1),
        ]
        self.sim.start_mission(wps, speed=75)
        self.assertTrue(self.sim.mission_active)
        self._advance(1.5)
        self.assertGreater(self.sim.distance_travelled_m, 1.0)
        self.sim.pause_mission()
        self.assertTrue(self.sim.mission_paused)
        self.sim.resume_mission()
        self.assertFalse(self.sim.mission_paused)
        self.sim.abort_mission()
        self.assertFalse(self.sim.mission_active)

    def test_hardware_bridge_disconnection_failsafe(self) -> None:
        hw = HardwareBridge()
        hw.detach()
        self.assertFalse(hw.connected)
        self.assertTrue(hw.failsafe_triggered)
        self.assertEqual(hw.motor_left, 0)
        self.assertEqual(hw.motor_right, 0)
        self.assertEqual(hw.boat_status, BoatStatus.OFFLINE)


if __name__ == "__main__":
    unittest.main()
