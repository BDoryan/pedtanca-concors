import { isRoundComplete, replay, type ContestFile } from '../engine'

/** Avancement d'un concours, du plus important au moins important : étape, tours, résultats saisis, inscrits. */
export function progress(file: ContestFile): { steps: number[]; results: number } {
  const state = replay(file)
  const results = state.rounds.flatMap((round) => round.parties).filter((party) => party.winner !== null).length
  const stage = { WAITING: 0, READY: 0, START: 1, FINISH: 2 }[state.status]
  const last = state.rounds.at(-1)
  return { steps: [stage, state.rounds.length, last && isRoundComplete(state) ? 1 : 0, results, state.teams.length], results }
}

/** Laquelle de deux versions d'un concours est la plus avancée ; null si rien ne les départage. */
export function moreAdvanced(first: ContestFile, second: ContestFile): 'first' | 'second' | null {
  const [a, b] = [progress(first).steps, progress(second).steps]
  const index = a.findIndex((step, position) => step !== b[position])
  if (index === -1) return null
  return a[index]! > b[index]! ? 'first' : 'second'
}
