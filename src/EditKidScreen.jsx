import { useEffect, useState } from 'react'
import EmojiGrid from './EmojiGrid.jsx'
import { validateKidName, MAX_KID_NAME_LENGTH } from './kids.js'
import { starBalance } from './stars.js'
import { watchFamily, familyHasPin } from './family.js'
import { errorDetail } from './errorMessage.js'
import { T, Label } from './T.jsx'
import { tBoth, tZh } from './i18n.js'
import BackBar from './BackBar.jsx'
import Modal from './Modal.jsx'
import { PinGate, PinSetup } from './PinGate.jsx'

// Everything about a kid that isn't their stars: what they're called
// and what they look like.
//
// The two save differently on purpose. An avatar is a choice from a
// grid, so tapping one is the whole gesture and it saves there and
// then. A name is typed, and typing is not a decision until it stops —
// so that one waits for a button.
export default function EditKidScreen(props) {
  // Watched here rather than in App, which has no other use for it,
  // and the same way the grown-up and rewards screens do it.
  const [family, setFamily] = useState(undefined)

  useEffect(() => {
    if (!props.familyCode) return undefined
    return watchFamily(props.familyCode, setFamily, () => setFamily(null))
  }, [props.familyCode])

  return <EditKidView {...props} family={family} />
}

// Kept apart from the subscription above so the screen can be
// rendered from fixed data, Firestore being out of reach from a test.
export function EditKidView({
  familyCode, kid, family, unlocked, onUnlock, onSaveName, onSaveAvatar, onDelete, onBack,
}) {
  const [busy, setBusy] = useState(false)
  // Shown straight away so the tap feels answered, and put back if the
  // write doesn't land — the kid list stays the source of truth. Held
  // up here so the big icon and the grid can't disagree.
  const [picked, setPicked] = useState(null)
  const [avatarError, setAvatarError] = useState('')
  const avatar = picked ?? kid.avatar

  async function handlePick(next) {
    setPicked(next)
    setAvatarError('')
    setBusy(true)
    try {
      await onSaveAvatar(next)
    } catch (err) {
      console.error('Failed to update avatar:', err)
      setAvatarError(tBoth('errSaveAvatar', { detail: errorDetail(err) }))
      setPicked(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="screen">
      <BackBar onBack={onBack} disabled={busy} />
      <div className="hero-icon" aria-hidden="true">{avatar}</div>
      <h1><T k="editKidTitle" vars={{ name: kid.name }} /></h1>
      <NameField kid={kid} onSave={onSaveName} onBusyChange={setBusy} />
      <p className="subtitle edit-kid-avatar-label"><T k="pickNewAvatar" /></p>
      <EmojiGrid value={avatar} onChange={handlePick} />
      {avatarError && <p className="form-error">{avatarError}</p>}
      <DeleteKid
        familyCode={familyCode}
        kid={kid}
        family={family}
        unlocked={unlocked}
        onUnlock={onUnlock}
        onDelete={onDelete}
        onBusyChange={setBusy}
      />
    </div>
  )
}

// Removing a kid, which is the one thing on this screen that cannot be
// undone: their stars and every entry in their history go with them.
//
// So it asks twice over. The PIN, because the rest of this screen is a
// kid's to play with and this is not — a sibling wiped as a prank is
// not a prank you can take back. Then the question itself, which says
// out loud what is about to be lost rather than asking "are you sure"
// about an unnamed thing.
function DeleteKid({ familyCode, kid, family, unlocked, onUnlock, onDelete, onBusyChange }) {
  const [asking, setAsking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const { earned, balance } = starBalance(kid)

  // A family that has never set a PIN sets one here rather than being
  // waved through: the alternative is that the gate on the most
  // destructive thing in the app is the easiest to walk past.
  const needsGate = family !== undefined && !unlocked

  function close() {
    setAsking(false)
    setError('')
  }

  async function confirm() {
    setDeleting(true)
    setError('')
    onBusyChange(true)
    try {
      await onDelete()
      // No close() and no state afterwards: the kid is gone, and the
      // screen goes with them.
    } catch (err) {
      console.error('Failed to delete a kid:', err)
      setError(tBoth('errDeleteKid', { detail: errorDetail(err) }))
      setDeleting(false)
      onBusyChange(false)
    }
  }

  return (
    <>
      <button className="text-btn danger-btn bi-inline" type="button" onClick={() => setAsking(true)}>
        <T k="deleteKid" />
      </button>

      {asking && (
        <Modal onClose={deleting ? () => {} : close} labelledBy="delete-kid-title">
          <p className="confirm-title" id="delete-kid-title">
            <T k="deleteKidTitle" vars={{ name: kid.name }} />
          </p>
          <p className="confirm-reward">
            <span aria-hidden="true">{kid.avatar}</span> <Label value={kid.name} />
          </p>

          {needsGate ? (
            <>
              <p className="confirm-body"><T k="deleteKidLocked" /></p>
              {family === null || !familyHasPin(family)
                ? <PinSetup familyCode={familyCode} onSaved={onUnlock} />
                : <PinGate family={family} onUnlocked={onUnlock} />}
              <button className="preset-btn wide-btn" type="button" onClick={close}>
                <T k="cancel" />
              </button>
            </>
          ) : (
            <>
              {/* The numbers, not a warning. "20 stars and 14 entries"
                  is a thing a parent can weigh; "this cannot be
                  undone" is a thing they have learned to tap past. */}
              <p className="confirm-body">
                <T k="deleteKidBody" vars={{ name: kid.name, earned, balance }} />
              </p>
              <p className="confirm-grownup"><T k="deleteKidForever" /></p>
              {error && <p className="form-error">{error}</p>}
              <div className="confirm-actions">
                <button
                  className="preset-btn wide-btn delete-confirm-btn"
                  type="button"
                  onClick={confirm}
                  disabled={deleting}
                >
                  <T k={deleting ? 'deletingKid' : 'deleteKidYes'} />
                </button>
                <button className="preset-btn wide-btn" type="button" onClick={close} disabled={deleting}>
                  <T k="cancel" />
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  )
}

function NameField({ kid, onSave, onBusyChange }) {
  const [name, setName] = useState(kid.name)
  const [problem, setProblem] = useState(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  const changed = name.trim() !== kid.name

  useEffect(() => {
    if (!saved) return undefined
    const timer = setTimeout(() => setSaved(false), 2000)
    return () => clearTimeout(timer)
  }, [saved])

  async function handleSubmit(event) {
    event.preventDefault()
    const result = validateKidName(name)
    if (!result.ok) return setProblem('nameNeeded')
    setProblem(null)
    setError('')
    setSaved(false)
    setSaving(true)
    onBusyChange(true)
    try {
      await onSave(result.value)
      // Shown as typed-and-trimmed, so the field agrees with what was
      // actually stored rather than keeping stray spaces on screen.
      setName(result.value)
      setSaved(true)
    } catch (err) {
      console.error('Failed to rename a kid:', err)
      setError(tBoth('errSaveName', { detail: errorDetail(err) }))
    } finally {
      setSaving(false)
      onBusyChange(false)
    }
  }

  return (
    <form className="edit-name-form" onSubmit={handleSubmit}>
      <label className="subtitle" htmlFor="kid-rename"><T k="theirName" /></label>
      <div className="edit-name-row">
        <input
          id="kid-rename"
          className="text-input"
          value={name}
          onChange={e => { setName(e.target.value); setProblem(null) }}
          placeholder={tZh('namePlaceholder')}
          maxLength={MAX_KID_NAME_LENGTH}
          autoComplete="off"
        />
        <button className="preset-btn" type="submit" disabled={saving || !changed}>
          <T k={saving ? 'savingName' : 'saveChanges'} />
        </button>
      </div>
      {problem && <p className="form-error"><T k={problem} /></p>}
      {error && <p className="form-error">{error}</p>}
      {saved && <p className="confirm-grownup"><T k="nameSaved" /></p>}
    </form>
  )
}
