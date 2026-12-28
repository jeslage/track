import { CheckCircleIcon } from "@phosphor-icons/react";
import { answerDevice } from "@track/shared/auth-client";
import { cleanDeviceCode, DEVICE_CODE_LENGTH } from "@track/shared/device-code";
import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@/components/ui/input-otp";
import { AuthPage } from "./auth-card";

type State = { step: "typing" } | { step: "checking" } | { step: "done" } | { step: "error"; message: string };

/**
 * `/device`: where a `track login` ends. The terminal shows a code, the signed-in person types it here, and the login is
 * approved the moment the last character is in. The code is only ever typed or pasted, never taken from the address: a
 * link someone else sends must not be able to pre-load their code. (Not being signed in is handled before this page:
 * every call answers 401 and the app goes to the sign-in page and back.)
 */
export function DevicePage() {
  const t = useTranslations("auth.device");
  const [state, setState] = useState<State>({ step: "typing" });
  const [value, setValue] = useState("");

  async function submit(code: string) {
    setState({ step: "checking" });
    const result = await answerDevice(cleanDeviceCode(code), true);
    if (result.ok) return setState({ step: "done" });
    setValue("");
    setState({ step: "error", message: result.error });
  }

  if (state.step === "done")
    return (
      <AuthPage title={t("metaTitle")}>
        <div className="flex flex-col items-center gap-3 text-center">
          <CheckCircleIcon className="size-12 text-primary" weight="fill" />
          <h1 className="font-semibold text-xl">{t("approved")}</h1>
          <p className="text-muted-foreground text-sm">{t("approvedHelp")}</p>
        </div>
      </AuthPage>
    );

  const slots = Array.from({ length: DEVICE_CODE_LENGTH }, (_, n) => n);
  const half = DEVICE_CODE_LENGTH / 2;
  const slot = "size-12 font-mono text-lg";
  return (
    <AuthPage title={t("metaTitle")}>
      <div className="flex flex-col items-center gap-4 text-center">
        <h1 className="font-semibold text-xl">{t("enterCode")}</h1>
        <InputOTP
          autoFocus
          maxLength={DEVICE_CODE_LENGTH}
          pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
          pasteTransformer={cleanDeviceCode}
          value={value}
          onChange={(next) => setValue(cleanDeviceCode(next))}
          onComplete={submit}
          disabled={state.step === "checking"}
          aria-label={t("codeLabel")}
        >
          <InputOTPGroup>
            {slots.slice(0, half).map((index) => (
              <InputOTPSlot key={index} index={index} className={slot} aria-invalid={state.step === "error"} />
            ))}
          </InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup>
            {slots.slice(half).map((index) => (
              <InputOTPSlot key={index} index={index} className={slot} aria-invalid={state.step === "error"} />
            ))}
          </InputOTPGroup>
        </InputOTP>
        <p className="min-h-5 text-destructive text-sm" aria-live="polite">
          {state.step === "error" ? state.message : ""}
        </p>
      </div>
    </AuthPage>
  );
}
