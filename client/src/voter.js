// Anonymous id that lets the server stop the same browser voting twice in one poll.
const KEY = 'livepoll_voter_id';

export const getVoterId = () => {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch (err) {
    // Storage blocked: fall back to an id that lasts for this page load only.
    return `tmp${Math.random().toString(36).slice(2)}${Date.now().toString(36)}xx`;
  }
};
