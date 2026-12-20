import React, { useCallback, useEffect, useRef, useState } from "react";

interface JoystickControlProps {
  disabled?: boolean;
  onThrust: (left: number, right: number) => void;
  onStop: () => void;
}

export const JoystickControl: React.FC<JoystickControlProps> = ({
  disabled = false,
  onThrust,
  onStop,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const vectorRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const MAX_RADIUS = 40;

  const computeDifferential = (nx: number, ny: number): [number, number] => {
    const throttle = ny * 100;
    const turn = nx * 70;
    const left = Math.max(-100, Math.min(100, Math.round(throttle + turn)));
    const right = Math.max(-100, Math.min(100, Math.round(throttle - turn)));
    return [left, right];
  };

  const releaseStick = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (draggingRef.current) {
      draggingRef.current = false;
      vectorRef.current = { x: 0, y: 0 };
      setKnob({ x: 0, y: 0 });
      onStop();
    }
  }, [onStop]);

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      if (!padRef.current || disabled) return;
      const rect = padRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > MAX_RADIUS) {
        dx = (dx / dist) * MAX_RADIUS;
        dy = (dy / dist) * MAX_RADIUS;
      }
      setKnob({ x: dx, y: dy });
      const nx = dx / MAX_RADIUS;
      const ny = -dy / MAX_RADIUS;
      vectorRef.current = { x: nx, y: ny };
      const [l, r] = computeDifferential(nx, ny);
      onThrust(l, r);
    },
    [disabled, onThrust]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      updateFromClient(e.clientX, e.clientY);
    };
    const onUp = () => releaseStick();

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("blur", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onUp);
      releaseStick();
    };
  }, [updateFromClient, releaseStick]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    draggingRef.current = true;
    updateFromClient(e.clientX, e.clientY);
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      if (!draggingRef.current) return;
      const [l, r] = computeDifferential(vectorRef.current.x, vectorRef.current.y);
      onThrust(l, r);
    }, 220);
  };

  return (
    <div className="glass-panel flex flex-col items-center rounded-xl p-2.5 select-none">
      <div className="mb-1.5 text-[10px] font-bold tracking-wider text-sky-700">
        USV JOYSTICK
      </div>
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        className={`relative flex h-28 w-28 cursor-grab items-center justify-center rounded-full border border-slate-300 bg-slate-100 shadow-inner touch-none ${
          disabled ? "opacity-40 cursor-not-allowed" : "active:cursor-grabbing"
        }`}
      >
        <div className="pointer-events-none absolute h-px w-20 bg-slate-300" />
        <div className="pointer-events-none absolute h-20 w-px bg-slate-300" />
        <span className="pointer-events-none absolute top-1 text-[8px] font-bold text-slate-500">
          FWD
        </span>
        <span className="pointer-events-none absolute bottom-1 text-[8px] font-bold text-slate-500">
          REV
        </span>
        <span className="pointer-events-none absolute left-1.5 text-[8px] font-bold text-slate-500">
          L
        </span>
        <span className="pointer-events-none absolute right-1.5 text-[8px] font-bold text-slate-500">
          R
        </span>

        <div
          className="h-10 w-10 rounded-full border-2 border-sky-600 bg-white shadow-md transition-transform duration-75"
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>
    </div>
  );
};
