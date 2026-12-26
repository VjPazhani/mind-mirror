import { diaryKey, pendingNotes, queueNote, syncNotes } from "./offline-queue.js";

const form = document.querySelector("form");
const field = document.querySelector("textarea");
const status = document.querySelector("[role=status]");
const list = document.querySelector("ul");
const workspaceId = localStorage.getItem(diaryKey);

function render() {
  const notes = pendingNotes(workspaceId);
  list.replaceChildren(...notes.map(note => {
    const item = document.createElement("li");
    item.textContent = note.text;
    return item;
  }));
  if (notes.length) status.textContent = "Saved on this device";
  return notes.length;
}

async function sync() {
  if (!render() || !navigator.onLine) return;
  try {
    await syncNotes(workspaceId);
    if (!render()) status.textContent = "Synced to diary.";
  } catch {
    status.textContent = "Saved on this device. Sync will retry when connected.";
  }
}

if (workspaceId) {
  form.hidden = false;
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      queueNote(workspaceId, field.value);
      field.value = "";
      void sync();
    } catch {
      status.textContent = "Could not save on this device. Check your entry and available storage.";
    }
  });
  window.addEventListener("online", sync);
  window.addEventListener("storage", event => {
    if (event.key === "mind-mirror:account-change") window.location.reload();
    else render();
  });
  window.setInterval(sync, 15000);
  void sync();
} else {
  status.textContent = "Open your diary online once to enable offline saving.";
}
