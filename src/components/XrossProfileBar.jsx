import { useState, useRef, useEffect } from "react";

const NAME_KEY = "reactron_username";
const STATUS_KEY = "reactron_status";
const PFP_KEY = "reactron_pfp";

export default function XrossProfileBar({
  supabase,
  uid,
  username,
  setUsername,
  statusText,
  setStatusText,
  pfpUrl,
  setPfpUrl,
  onOpenAppearance,
}) {
  const [open, setOpen] = useState(false);
  const [draftName, setDraftName] = useState(username || "");
  const [draftStatus, setDraftStatus] = useState(statusText || "Online");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (open) {
      setDraftName(username || "");
      setDraftStatus(statusText || "Online");
    }
  }, [open, username, statusText]);

  const resizeToWebp = (file) =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 160, 160);
        canvas.toBlob(
          (blob) => {
            if (!blob) return reject(new Error("Could not compress image"));
            resolve(blob);
          },
          "image/webp",
          0.85
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Invalid image file"));
      };
      img.src = objectUrl;
    });

  const handlePfpChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !uid || !supabase) return;

    setUploading(true);
    try {
      const webpBlob = await resizeToWebp(file);
      const filePath = `${uid}.webp`;

      const { error: uploadError } = await supabase.storage
        .from("pfps")
        .upload(filePath, webpBlob, {
          contentType: "image/webp",
          upsert: true,
        });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("pfps").getPublicUrl(filePath);
      const bustedUrl = `${data.publicUrl}?v=${Date.now()}`;
      setPfpUrl(bustedUrl);
      try { window.localStorage.setItem(PFP_KEY, bustedUrl); } catch {}
    } catch (err) {
      alert("PFP upload failed: " + err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    const cleanName = draftName.trim() || "Yufle";
    const cleanStatus = draftStatus.trim() || "Online";
    setUsername(cleanName);
    setStatusText(cleanStatus);
    try {
      window.localStorage.setItem(NAME_KEY, cleanName);
      window.localStorage.setItem(STATUS_KEY, cleanStatus);
    } catch {}
    setOpen(false);
  };

  return (
    <>
      <div className="pc-xross-row">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Change Profile Picture"
          className="pc-xross-pfp-btn"
        >
          {pfpUrl ? (
            <img src={pfpUrl} alt="Profile" className="pc-xross-pfp-img" />
          ) : (
            <span className="pc-xross-pfp-letter">
              {(username || "Y")[0].toUpperCase()}
            </span>
          )}
        </button>

        <div className="pc-xross-pill">
          <div className="pc-xross-meta" onClick={() => setOpen(true)} style={{ cursor: "pointer" }}>
            <div className="pc-xross-name">{username || "Yufle"}</div>
            <div className="pc-xross-status">{statusText || "Online"}</div>
          </div>

          <button
            type="button"
            onClick={() => (typeof onOpenAppearance === "function" ? onOpenAppearance() : setOpen(true))}
            aria-label="Appearance Settings"
            className="pc-xross-gear-btn"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
              <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.37 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.57 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z" />
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div className="pc-xross-modal-wrap">
          <form onSubmit={handleSave} className="pc-xross-modal">
            <div className="pc-xross-modal-title">Profile Settings</div>

            <div className="pc-xross-picker-row">
              <div className="pc-xross-preview">
                {pfpUrl ? (
                  <img src={pfpUrl} alt="PFP Preview" className="pc-xross-pfp-img" />
                ) : (
                  <span>{(draftName || "Y")[0].toUpperCase()}</span>
                )}
              </div>

              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePfpChange}
                  hidden
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="pc-xross-upload-btn"
                >
                  {uploading ? "Compressing & Uploading..." : "Choose PFP"}
                </button>
                <div className="pc-xross-hint">
                  160×160 WebP • overwrites your avatar
                </div>
              </div>
            </div>

            <label className="pc-xross-label">Display Name</label>
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              maxLength={24}
              placeholder="Yufle"
              className="pc-xross-input"
            />

            <label className="pc-xross-label">Status Text</label>
            <input
              value={draftStatus}
              onChange={(e) => setDraftStatus(e.target.value)}
              maxLength={40}
              placeholder="Online"
              className="pc-xross-input"
            />

            <div className="pc-xross-actions">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="pc-xross-cancel"
              >
                Cancel
              </button>
              <button type="submit" className="pc-xross-save">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
