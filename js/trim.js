// Where clips begin and end, and what plays after what. Pure logic.
//
// A clip: { from, to, start, end, at }, in seconds. start and end are what is
// kept of the source video, from and to how far they can be moved; the draft
// that plays on the page holds all of from..to, beginning at `at`.

const ROOM = 10; // seconds a clip can be made longer at either end
const SHORTEST = 0.5;
const FADE = 0.5; // seconds in which the finished video goes dark and quiet
const HAIR = 0.02;

const clamp = (v, low, high) => Math.max(low, Math.min(Math.max(low, high), v));

// How far each time range of one video can be stretched, without reaching into
// the next one: [{ from, to }].
export function roomFor(ranges, duration) {
  return ranges.map(({ start, end }, i) => ({
    from: Math.max(0, start - ROOM, ranges[i - 1]?.end ?? 0),
    to: Math.min(duration, end + ROOM, ranges[i + 1]?.start ?? duration),
  }));
}

// Where an edge ("start" or "end") ends up when it is moved to time t.
export function moved(clip, edge, t) {
  return edge === "start"
    ? clamp(t, clip.from, clip.end - SHORTEST)
    : clamp(t, Math.min(clip.to, clip.start + SHORTEST), clip.to);
}

export const lengthOf = (clips) => clips.reduce((sum, clip) => sum + clip.end - clip.start, 0);

// How bright and how loud the finished video is, from 0 to 1, when that many
// seconds of it are left.
export const lightAt = (left) => clamp(left / FADE, 0, 1);

// Where the kept part of a clip lies in the draft.
export const startAt = (clip) => clip.at + clip.start - clip.from;
export const endAt = (clip) => clip.at + clip.end - clip.from;

// Seconds of the finished video before `time` of the draft, in the clip at `index`.
export function elapsed(clips, index, time) {
  const clip = clips[index];
  return lengthOf(clips.slice(0, index)) + clamp(time - startAt(clip), 0, clip.end - clip.start);
}

// The clip that should be on at `time`: this one, or the next once it is over.
// One past the last clip means that the video has ended.
export const clipOn = (clips, index, time) => (time < endAt(clips[index]) - HAIR ? index : index + 1);

// All the footage laid end to end, from 0 to 1. place(video, t) is where a
// moment of a video lies on it; borders are where one video follows another.
export function layOut(videos) {
  const starts = new Map();
  let total = 0;
  for (const video of videos) {
    starts.set(video, total);
    total += video.duration;
  }
  return {
    place: (video, t) => (starts.get(video) + t) / total,
    borders: [...starts.values()].slice(1).map((start) => start / total),
  };
}
