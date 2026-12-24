export const canDictate = () => typeof (window.SpeechRecognition || window.webkitSpeechRecognition) === 'function';

export function dictate(onText, onEnd, onError) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (typeof Recognition !== 'function') return null;
  const recognition = new Recognition();
  recognition.lang = 'en-IN';
  const finish = () => {
    recognition.onresult = recognition.onerror = recognition.onend = null;
    onEnd();
  };
  recognition.onresult = event => {
    const text = event.results[event.resultIndex ?? 0]?.[0]?.transcript;
    if (text?.trim()) onText(text.trim());
  };
  recognition.onerror = event => {
    finish();
    if (event.error !== 'aborted') onError(event.error);
  };
  recognition.onend = finish;
  recognition.start();
  return recognition;
}
