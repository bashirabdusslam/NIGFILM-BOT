import { useEffect, useState } from "react";
import {
  cancelUpload,
  dismissJob,
  getUploadConfig,
  isActive,
  resumeUpload,
  startFileUpload,
  subscribeUploads,
} from "./uploadManager";
import "./UploadDock.css";

function size(bytes) {
  const value = Number(bytes || 0);
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(value / 1024)} KB`;
}

// Floating panel that shows admin video uploads on every page.
export default function UploadDock() {
  const [jobs, setJobs] = useState([]);
  const [open, setOpen] = useState(true);

  useEffect(() => subscribeUploads(setJobs), []);

  if (!jobs.length) return null;

  const active = jobs.some(isActive);

  function resumeWithFile(job, file) {
    if (!file) return;
    if (file.name !== job.fileName || file.size !== job.fileSize) {
      if (!window.confirm("Wannan ba file ɗin da aka fara upload ba ne. A fara sabo?")) return;
    }
    dismissJob(job.id);
    const { apiUrl, getToken } = getUploadConfig();
    startFileUpload({ apiUrl, getToken, filmId: job.filmId, title: job.title, file });
  }

  return (
    <div className="upload-dock" role="status" aria-live="polite">
      <button type="button" className="upload-dock-head" onClick={() => setOpen((value) => !value)}>
        <span>{active ? "⬆️ Upload yana gudana" : "🎬 Video uploads"} ({jobs.length})</span>
        <span>{open ? "▾" : "▴"}</span>
      </button>

      {open && (
        <div className="upload-dock-body">
          {active && (
            <p className="upload-dock-note">
              Upload zai ci gaba ko ka bar wannan shafi. Kada ka rufe app/tab har sai ya gama.
            </p>
          )}

          {jobs.map((job) => {
            const percent = job.status === "encoding" || job.status === "fetching"
              ? Number(job.encodeProgress || 0)
              : Number(job.progress || 0);
            return (
              <div key={job.id} className={`upload-dock-job is-${job.status}`}>
                <div className="upload-dock-row">
                  <strong>{job.kind === "link" ? "🔗" : "📁"} {job.title}</strong>
                  {job.kind === "file" && job.status === "uploading" && <span>{percent.toFixed(1)}%</span>}
                </div>

                {job.fileName && (
                  <small>
                    {job.fileName} · {size(job.fileSize)}
                  </small>
                )}

                {job.status !== "ready" && job.status !== "error" && (
                  <div className="upload-dock-track">
                    <div
                      className={`upload-dock-bar${job.status === "preparing" || (job.kind === "link" && !percent) ? " is-busy" : ""}`}
                      style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
                    />
                  </div>
                )}

                <p>{job.message}</p>

                <div className="upload-dock-actions">
                  {(job.status === "error" || job.status === "paused") && job.kind === "file" && (
                    <button type="button" onClick={() => resumeUpload(job.id) || alert("Zaɓi file ɗin kuma.")}>
                      ▶️ Ci gaba
                    </button>
                  )}

                  {job.status === "interrupted" && (
                    <label className="upload-dock-file">
                      📁 Zaɓi file ɗin
                      <input
                        type="file"
                        accept="video/*,.mp4,.mkv,.mov,.avi"
                        onChange={(event) => resumeWithFile(job, event.target.files?.[0] || null)}
                      />
                    </label>
                  )}

                  {job.kind === "file" && ["preparing", "uploading", "retrying", "paused", "error", "interrupted"].includes(job.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm("Ka tabbata kana son dakatar da wannan upload?")) cancelUpload(job.id);
                      }}
                    >
                      ✖ Dakatar
                    </button>
                  )}

                  {!isActive(job) && !["uploading", "interrupted", "paused"].includes(job.status) && (
                    <button type="button" onClick={() => dismissJob(job.id)}>
                      Rufe
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
