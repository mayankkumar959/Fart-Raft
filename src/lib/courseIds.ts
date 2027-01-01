// Stable wire IDs. Never reorder: the first digit after 0 encodes the course in room codes.
export const COURSE_IDS = ["original", "tidal-locks", "bumper-bay", "twin-forks", "whirlpool-bend", "piston-pass", "driftwood-run", "foglight-creek", "the-gauntlet"] as const;
export type CourseId = typeof COURSE_IDS[number];
export const isCourseId = (value: unknown): value is CourseId =>
  typeof value === "string" && (COURSE_IDS as readonly string[]).includes(value);
export function coursePrefix(id: CourseId): string {
  return id === "original" ? "" : "0" + COURSE_IDS.indexOf(id);
}
// Existing codes never included 0. All peers and late joiners resolve the same course
// without a new rooms column or changes to the WebRTC/LiveKit protocols.
export function courseIdForRoom(code: string | null | undefined): CourseId {
  const match = code?.match(/^0([1-8])/);
  return match ? COURSE_IDS[Number(match[1])] : "original";
}
export function generateCourseRoomCode(id: CourseId = "original"): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = coursePrefix(id);
  while (code.length < 6) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
// Existing leaderboard room_code column is nullable and has no FK. A reserved SOLO
// suffix (O is not in the room alphabet) scopes new solo results without schema edits.
export function leaderboardScope(id: CourseId, roomCode: string | null, mode: "solo" | "coop"): string | null {
  return mode === "coop" ? roomCode : id === "original" ? null : coursePrefix(id) + "SOLO";
}
