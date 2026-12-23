import { beforeEach, describe, expect, it } from 'vitest'
import type { IssueRecord, ItemType } from '../../api/types'
import { readIssueData, saveIssueData } from './issueCache'

beforeEach(() => localStorage.clear())

describe('issueCache', () => {
  it('keeps what has not loaded, and replaces a list that is now empty', () => {
    saveIssueData(7, { records: [{ id: 1, returnedAtUtc: null } as IssueRecord], types: [{ id: 2 } as ItemType] })
    saveIssueData(7, { records: [], types: undefined })
    expect(readIssueData(7)).toMatchObject({ records: [], types: [{ id: 2 }] })
  })
})
