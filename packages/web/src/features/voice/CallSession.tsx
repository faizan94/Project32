import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../api/client.ts';
import {
  ask,
  cancelAnswer,
  confirmAnswer,
  openQuestion,
  setQuietFocus,
  typeAnswer,
} from '../../design/ask.tsx';
import { useTopDialog } from '../../design/Dialog.tsx';
import { onToast } from '../../design/toast.tsx';
import { useAllActions } from '../../plugins/registry.tsx';
import { useSettings } from '../../state/settings.ts';
import { usePlace } from '../../state/place.ts';
import { type CallDeps, createCall, type Questions } from './call.ts';
import { DialogTalk } from './CallBar.tsx';
import { browserEars } from './recognition.ts';
import { createRenderWaiter } from './renders.ts';
import { browserVoice } from './speech.ts';
import { runFirst, useCall } from './store.ts';
import { watchTyping } from './typing.ts';
import { watchTalk } from './talk.ts';

const questions: Questions = {
  open: () => {
    const question = openQuestion();
    if (!question) return null;
    const { title, input, text } = question;
    const needsText = input?.required === true && text.trim() === '';
    return { title, needsText, text };
  },
  type: typeAnswer,
  confirm: confirmAnswer,
  cancel: cancelAnswer,
  ask: async (title) => (await ask({ title, confirm: 'Yes' })) !== null,
};

/** Runs the call while it is on. The bar is at the bottom, or in a dialog when one is open. */
export function CallSession() {
  const on = useCall((store) => store.on);
  const dialog = useTopDialog();
  if (!on) return null;
  return (
    <>
      <Session />
      {dialog && createPortal(<DialogTalk />, dialog)}
    </>
  );
}

function Session() {
  const actions = useAllActions();
  const latest = useRef(actions);
  const [renders] = useState(createRenderWaiter);
  useEffect(() => {
    latest.current = actions;
    renders.drawn();
  });
  useEffect(() => {
    const deps: CallDeps = {
      ears: browserEars,
      // Who types gets text back.
      voice: browserEars && browserVoice,
      watchTalk,
      questions,
      actions: () => latest.current,
      about: () => {
        const { selection, reviewId, pointId } = usePlace.getState();
        return {
          ...(selection?.kind === 'box' ? { boxId: selection.id } : {}),
          ...(reviewId ? { reviewId } : {}),
          ...(reviewId && pointId ? { pointId } : {}),
        };
      },
      ask: api.call,
      settled: renders.next,
      onChange: (state) => useCall.setState({ state }),
    };
    const call = createCall(deps, useSettings.getState().openMic);
    useCall.setState({ call });
    // Later, because React runs an effect twice while developing.
    queueMicrotask(runFirst);
    const stopToasts = onToast(({ text, tone }) => {
      if (tone === 'removed') call.announce(text);
    });
    // Enter in the call must never press a button of a question.
    setQuietFocus(true);
    const stopTyping = watchTyping((typing) => useCall.setState({ typing }));
    return () => {
      stopTyping();
      setQuietFocus(false);
      stopToasts();
      call.end();
      useCall.setState({ call: null });
    };
  }, [renders]);
  return null;
}
