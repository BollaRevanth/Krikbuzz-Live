export function SignOutDialog({ dialogRef, onClose, onConfirm }) {
  function cancel() {
    dialogRef.current.close();
  }

  return <dialog ref={dialogRef} className="auth-dialog sign-out-dialog" aria-labelledby="sign-out-title" aria-describedby="sign-out-description"
    onClose={onClose} onClick={event => { if (event.target === event.currentTarget) cancel(); }}>
    <section>
      <h2 id="sign-out-title">Sign out of Krikbuzz Live?</h2>
      <p id="sign-out-description">You can keep following the match. Sign back in to chat or make predictions.</p>
      <div className="sign-out-actions">
        <button type="button" className="button outline" onClick={cancel}>Cancel</button>
        <button type="button" className="button primary" onClick={() => { cancel(); onConfirm(); }}>Sign out</button>
      </div>
    </section>
  </dialog>;
}
