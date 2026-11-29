import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type en from '../locales/en.json';
import { authDiagnosticCode, authError } from './errors';

type Message = `auth.${keyof typeof en.auth}`;

export function useAuthTask() {
  const { t } = useTranslation();
  const active = useRef(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ key: Message; error: boolean; code?: string }>();

  async function run(task: () => Promise<unknown>, success?: Message) {
    if (active.current) return;
    active.current = true;
    setPending(true);
    setFeedback(undefined);
    try {
      await task();
      if (success) setFeedback({ key: success, error: false });
    } catch (error) {
      setFeedback({ key: authError(error), error: true, code: authDiagnosticCode(error) });
    } finally {
      active.current = false;
      setPending(false);
    }
  }

  return {
    pending,
    feedback: feedback && {
      text: t(feedback.key), error: feedback.error, code: feedback.code,
    },
    run,
  };
}
