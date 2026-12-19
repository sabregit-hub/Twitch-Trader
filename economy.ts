import { DatabaseSync } from 'node:sqlite'
import { Ledger, economy } from './ledger.ts'
export { economy } from './ledger.ts'

export class Economy extends Ledger {
  #local: DatabaseSync

  constructor(path = ':memory:', clock = Date.now, rules = economy) {
    const db = new DatabaseSync(path, { timeout: 5000 })
    super({
      exec: sql => db.exec(sql),
      prepare: sql => db.prepare(sql),
      atomic(fn) {
        db.exec('BEGIN IMMEDIATE')
        try {
          const result = fn()
          db.exec('COMMIT')
          return result
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      }
    }, clock, rules)
    this.#local = db
  }

  close() { if (this.#local.isOpen) this.#local.close() }
}
