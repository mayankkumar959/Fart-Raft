import { ALL_NEW_LEVELS } from "./index";
import { type CourseId, isCourseId } from "@/lib/courseIds";

export const COURSE_OPTIONS = [
  { levelId: "original" as CourseId, name: "Original Course", difficulty: "Classic", lobbyDescription: "The original river adventure: spikes, gates, crushers and mines." },
  ...ALL_NEW_LEVELS.filter(level => isCourseId(level.levelId)).map(level => ({
    levelId: level.levelId as CourseId, name: level.name, difficulty: level.difficulty, lobbyDescription: level.lobbyDescription
  }))
];
export const courseDetails = (id: CourseId) => COURSE_OPTIONS.find(level => level.levelId === id) ?? COURSE_OPTIONS[0];
