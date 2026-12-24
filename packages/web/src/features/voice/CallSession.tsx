import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../api/client.ts';
import { ask, cancelAnswer, confirmAnswer, openQuestion, typeAnswer } from '../../design/ask.tsx';
import { useTopDialog } from '../../design/Dialog.tsx';
import { onToast } from '../../design/toast.tsx';
import { useAllActions } from '../../plugins/registry.tsx';
import { usePlace } from '../../state/place.ts';
import { createCall, type Questions } from './call.ts';
import { CallBar } from './CallBar.tsx';
import { browserEars } from './recognition.ts';
import { browserVoice } from './speech.ts';
import { useCall } from './store.ts';

/** Long enough for the page to draw a new selection. */
const DRAW_MS = 60;

const questions: Questions = {
  open: () => {
    const question = openQuestion();
    if (!question) return null;
    const { title, input, text } = question;
    const needsText = input?.required === true && text.trim() === '';
    const wants = !input ? 'nothing' : input.required ? 'an answer' : 'a note';
    return { title, wants, needsText };
  },
  type: typeAnswer,
  confirm: confirmAnswer,
  cancel: cancelAnswer,
  ask: async (title) => (await ask({ title, confirm: 'Yes' })) !== null,
};

/** Runs the call while it is on. The bar is on the map, or in a dialog when one is open. */
export function CallSession() {
  const on = useCall((store) => store.on);
  const dialog = useTopDialog();
  if (!on) return null;
  return (
    <>
      <Session />
      {dialog && createPortal(<CallBar inDialog />, dialog)}
    </>
  );
}

function Session() {
  const actions = useAllActions();
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => {
    const call = createCall({
      ears: browserEars,
      // Who types gets text back.
      voice: browserEars && browserVoice,
      questions,
      actions: () => latest.current,
      about: () => {
        const { selection, reviewId } = usePlace.getState();
        return {
          ...(selection?.kind === 'box' ? { boxId: selection.id } : {}),
          ...(reviewId ? { reviewId } : {}),
        };
      },
      ask: api.call,
      settled: () => new Promise((resolve) => setTimeout(resolve, DRAW_MS)),
      onChange: (state) => useCall.setState({ state }),
    });
    useCall.setState({ call });
    const stopToasts = onToast(({ text, tone }) => {
      if (tone === 'removed') call.announce(text);
    });
    window.addEventListener('keydown', call.interrupt);
    return () => {
      window.removeEventListener('keydown', call.interrupt);
      stopToasts();
      call.end();
      useCall.setState({ call: null });
    };
  }, []);
  return null;
}
