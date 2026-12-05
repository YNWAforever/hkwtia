"use client";

import {useCallback, useRef} from "react";

/** React resets a form whenever its action resolves, including validation and conflict results. */
export function useActionFormReset() {
  const allowResetRef = useRef(false);
  const formRef = useCallback((form: HTMLFormElement | null) => {
    if (!form) return;
    const handleReset = (event: Event) => {
      if (!allowResetRef.current) event.preventDefault();
      allowResetRef.current = false;
    };
    form.addEventListener("reset", handleReset);
    return () => form.removeEventListener("reset", handleReset);
  }, []);
  return {formRef, allowResetRef};
}
