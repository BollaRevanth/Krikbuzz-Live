export const canNotify = () => 'Notification' in window && window.isSecureContext;

export async function notifyWicket(ball) {
  if (!canNotify() || Notification.permission !== 'granted') return;
  const registration = await navigator.serviceWorker?.getRegistration();
  const options = { body: ball.commentary, icon: '/icons/icon-192.png', tag: `wicket-${ball.seq}` };
  if (registration?.active) await registration.showNotification('Wicket · Krikbuzz Live', options);
  else new Notification('Wicket · Krikbuzz Live', options);
}
