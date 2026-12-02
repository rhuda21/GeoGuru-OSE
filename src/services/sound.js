/**
 * Plays short sound effects from /sound/<name>.mp3.
 */
const soundCache = {};

export function playSound(name, sound) {
  if (sound) {
    try {
      let audio = soundCache[name];
      if (!audio) {
        audio = new Audio(`/sound/${name}.mp3`);
        soundCache[name] = audio;
      }
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } catch {}
  }
}
