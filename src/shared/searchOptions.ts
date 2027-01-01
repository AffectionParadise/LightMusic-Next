import { installedSources } from './sources'

export const searchOptions = {
  pauseSearchHistoryInPrivate: false,
  pauseSuggestionsInPrivate: false,
  searchExcludedSources: '',
  searchAssistance: 'pinyin' as 'off' | 'spelling' | 'pinyin',
  suggestionDelayMs: 300 as 200 | 300 | 600,
  autoLoadNetworkPages: true,
  commandUsage: 'remember' as 'remember' | 'session' | 'pinned',
  browseRetentionDays: 90 as 7 | 30 | 90,
  discoveryRepeat: 'standard' as 'ignore' | 'standard' | 'less',
  commentInitialOrder: 'latest' as 'latest' | 'hot',
  reportInitialPeriod: 'year' as 'week' | 'month' | 'quarter' | 'year'
}

const choices: Record<string, readonly unknown[]> = {
  searchAssistance: ['off', 'spelling', 'pinyin'],
  suggestionDelayMs: [200, 300, 600],
  commandUsage: ['remember', 'session', 'pinned'],
  browseRetentionDays: [7, 30, 90],
  discoveryRepeat: ['ignore', 'standard', 'less'],
  commentInitialOrder: ['latest', 'hot'],
  reportInitialPeriod: ['week', 'month', 'quarter', 'year']
}

export function validSearchOption(key: string, value: unknown): boolean {
  if (!Object.hasOwn(searchOptions, key)) return true
  if (key === 'searchExcludedSources') {
    if (value === '') return true
    if (typeof value !== 'string' || value.length > installedSources.length * 3) return false
    const ids = value.split(',')
    return ids.length === new Set(ids).size && ids.every(id => installedSources.some(code => id === code))
  }
  return choices[key]?.includes(value) ?? typeof value === 'boolean'
}
