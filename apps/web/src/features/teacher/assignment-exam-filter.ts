import { fold } from '@/features/practice/catalog'
import { ENABLED_SKILLS, PART_SEED, SKILL_SEED, type ExamSummaryDto, type Skill } from '@toeic/shared'

export type AssignmentSkillFilter = 'ALL' | Skill
export type AssignmentPartFilter = 'ALL' | string

export type AssignmentExamFilterState = {
  query: string
  skill: AssignmentSkillFilter
  partCode: AssignmentPartFilter
}

export function getSkillFilterOptions(): Array<{ code: Skill; name: string }> {
  return [...SKILL_SEED]
    .filter((skill) => ENABLED_SKILLS.includes(skill.code))
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((skill) => ({ code: skill.code, name: skill.name }))
}

export function getPartFilterOptions(
  exams: ReadonlyArray<Pick<ExamSummaryDto, 'parts'>>,
  skill: AssignmentSkillFilter,
): Array<{ code: string; name: string; description: string }> {
  const hasFill = exams.some((exam) => exam.parts.some((part) => part.code === 'FILL_1'))
  return [...PART_SEED]
    .filter((part) => {
      if (part.code === 'FILL_1' && !hasFill) return false
      if (skill !== 'ALL' && part.skill !== skill) return false
      return true
    })
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((part) => ({
      code: part.code,
      name: part.code === 'FILL_1' ? part.name : (part.name.split(' — ')[0] ?? part.name),
      description: part.description,
    }))
}

export function reconcilePartFilter(
  exams: ReadonlyArray<Pick<ExamSummaryDto, 'parts'>>,
  nextSkill: AssignmentSkillFilter,
  currentPartCode: AssignmentPartFilter,
): AssignmentPartFilter {
  if (currentPartCode === 'ALL') return 'ALL'
  const allowed = getPartFilterOptions(exams, nextSkill)
  return allowed.some((part) => part.code === currentPartCode) ? currentPartCode : 'ALL'
}

export function filterAssignableExams<T extends Pick<ExamSummaryDto, 'code' | 'title' | 'parts'>>(
  exams: readonly T[],
  filter: AssignmentExamFilterState,
): T[] {
  const needle = fold(filter.query.trim())

  return exams.filter((exam) => {
    if (filter.skill !== 'ALL' && !exam.parts.some((part) => part.skill === filter.skill)) {
      return false
    }
    if (filter.partCode !== 'ALL' && !exam.parts.some((part) => part.code === filter.partCode)) {
      return false
    }
    if (!needle) return true

    if (fold(exam.title).includes(needle) || fold(exam.code).includes(needle)) {
      return true
    }

    return exam.parts.some((part) => fold(part.name).includes(needle) || fold(part.code).includes(needle))
  })
}
