const panel = document.querySelector('#offlineStudio');
const status = document.querySelector('#offlineStatus');
const install = document.querySelector('#installStudio');
let promptEvent;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let statusRevision = 0;
function updateStatus() {
  const revision = ++statusRevision;
  const controller = navigator.serviceWorker.controller;
  install.hidden = standalone() || !promptEvent;
  if (controller?.scriptURL !== new URL('./service-worker.js', document.baseURI).href) {
    status.textContent = 'Preparing offline studio… keep this page open.';
    return;
  }
  const channel = new MessageChannel();
  let timer;
  function finish(ready) {
    clearTimeout(timer);
    channel.port1.close();
    if (revision !== statusRevision) return;
    status.textContent = ready
      ? 'Offline ready. Your images stay on this device.'
      : 'Offline assets incomplete. Reopen online to retry.';
  }
  channel.port1.onmessage = event => finish(event.data === true);
  timer = setTimeout(()=>finish(false),5000);
  try { controller.postMessage('DITHERRUNE_OFFLINE_STATUS',[channel.port2]); }
  catch { finish(false); }
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  updateStatus();
});
window.addEventListener('appinstalled', () => {
  promptEvent = undefined;
  updateStatus();
});
install.addEventListener('click', async () => {
  const action = promptEvent;
  if (!action) return;
  promptEvent = undefined;
  install.hidden = true;
  try { await action.prompt(); await action.userChoice; } catch { /* browser may withdraw prompt */ }
  updateStatus();
});
if ('serviceWorker' in navigator && window.isSecureContext) {
  panel.hidden = false;
  updateStatus();
  navigator.serviceWorker.addEventListener('controllerchange', updateStatus);
  navigator.serviceWorker.register(new URL('./service-worker.js', document.baseURI), {updateViaCache:'none'})
    .then(registration => {
      navigator.serviceWorker.ready.then(updateStatus);
      const observe = worker => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'redundant' && !navigator.serviceWorker.controller) status.textContent = 'Offline setup could not finish. Reopen online to retry.';
        });
      };
      observe(registration.installing);
      registration.addEventListener('updatefound', () => observe(registration.installing));
    })
    .catch(() => { status.textContent = 'Offline setup unavailable. The web editor still works online.'; });
}
