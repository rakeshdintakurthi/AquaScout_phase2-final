import React, { useState } from "react";
import { Compass, FlaskConical, FileBarChart2, Gamepad2, Globe, X } from "lucide-react";
import { useI18n } from "../i18n";

interface OnboardingTourProps {
  open: boolean;
  onClose: () => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({ open, onClose }) => {
  const { t } = useI18n();
  const [step, setStep] = useState(0);

  if (!open) return null;

  const steps = [
    {
      icon: Compass,
      title: t("onboardStep1Title"),
      body: t("onboardStep1Body"),
    },
    {
      icon: Globe,
      title: t("onboardStep2Title"),
      body: t("onboardStep2Body"),
    },
    {
      icon: Gamepad2,
      title: t("onboardStep3Title"),
      body: t("onboardStep3Body"),
    },
    {
      icon: FlaskConical,
      title: t("onboardStep4Title"),
      body: t("onboardStep4Body"),
    },
    {
      icon: FileBarChart2,
      title: t("onboardStep5Title"),
      body: t("onboardStep5Body"),
    },
  ];

  const current = steps[step];
  const Icon = current.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AquaScout Onboarding"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-600">
                {t("stepLabel")} {step + 1} / {steps.length}
              </div>
              <h3 className="text-base font-bold text-slate-900">{current.title}</h3>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close onboarding"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">{current.body}</p>

        <div className="mt-5 flex items-center justify-between">
          <div className="flex gap-1.5">
            {steps.map((_, idx) => (
              <span
                key={idx}
                className={`h-2 rounded-full transition-all ${
                  idx === step ? "w-6 bg-sky-600" : "w-2 bg-slate-200"
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t("prevBtn")}
              </button>
            )}
            {step < steps.length - 1 ? (
              <button
                onClick={() => setStep((s) => s + 1)}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
              >
                {t("nextBtn")}
              </button>
            ) : (
              <button
                onClick={() => {
                  setStep(0);
                  onClose();
                }}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {t("finishBtn")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
