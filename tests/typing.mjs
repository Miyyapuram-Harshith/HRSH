import assert from 'node:assert/strict'
import {newRun,strike,stats,passage} from '../src/games/typing/practice.ts'
const text='red fox'
let run=newRun()
for(const key of 'red xfox') run=strike(run,text,key)
assert.deepEqual(run.review,['fox'])
assert.equal(run.cursor,7)
assert.deepEqual(run.errors,{f:1})
assert.equal(run.best,4)
assert.deepEqual(stats(run,3000),{accuracy:88,wpm:28})
assert.equal(strike(run,text,'Backspace').cursor,6)
assert.equal(passage('Review',run.review,3,false,false),'fox fox fox')
console.log('Typing accuracy, progress, combo and drill tests passed')
