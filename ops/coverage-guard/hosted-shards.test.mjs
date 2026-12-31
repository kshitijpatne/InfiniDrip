import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { partition, validateProof, validateCounters, isHostedCoverageCollector, isHostedInventoryDiscovery, shardArgs } from './hosted-shards.mjs';

import { evaluateEpic32TestBoundary } from "./run-vitest.mjs";

const files = Array.from({length:32},(_,i)=>'src/'+i+'.test.ts').sort();
const identity = {sha:'merge', tree:'tree', lock:'lock', node:'v22.23.5', version:'2.1.9', run:'12', attempt:'1'};
const fileDigest = createHash('sha256').update(JSON.stringify(files)).digest('hex');
const fixture = () => {
  const parts=partition(files);
  return [{identity,files,parts,fileDigest},parts.map((paths,index)=>({identity,files:paths,index:index+1,exit:0}))];
};

test('accepts a disjoint complete Vitest partition',()=>{
  const [plan,records]=fixture();
  assert.deepEqual(plan.parts.flat().sort(),files);
  assert.doesNotThrow(()=>validateProof(plan,records,identity));
});

test('rejects missing, duplicate, foreign and failed shards',()=>{
  const [plan,records]=fixture();
  assert.throws(()=>validateProof(plan,records.slice(1),identity),/Missing/);
  assert.throws(()=>validateProof(plan,[records[1],...records.slice(1)],identity),/duplicate/);
  for(const record of [
    {...records[0],identity:{...identity,sha:'different'}},
    {...records[0],identity:{...identity,attempt:'2'}},
    {...records[0],exit:1},
    {...records[0],files:records[1].files},
  ]) assert.throws(()=>validateProof(plan,[record,...records.slice(1)],identity),/mismatched/);
});

test('refuses an incomplete coverage denominator or an uncovered counter',()=>{
  const loc={start:{line:1,column:0},end:{line:1,column:5}};
  const path='src/sample.ts';
  const data={path,statementMap:{0:loc},fnMap:{0:{name:'fn',decl:loc,loc,line:1}},
    branchMap:{0:{type:'if',loc,locations:[loc],line:1}},s:{0:1},f:{0:1},b:{0:[1]}};
  const metric={total:1,covered:1,skipped:0,pct:100};
  const total={lines:metric,statements:metric,functions:metric,branches:metric};
  assert.doesNotThrow(()=>validateCounters({[path]:data},{total},[path]));
  assert.throws(()=>validateCounters({[path]:data},{total},[path,'src/missing.ts']),/denominator/);
  assert.throws(()=>validateCounters({[path]:{...data,s:{0:0}}},{total},[path]),/Incomplete/);
});

test('collector admission requires both the exact arguments and hosted binding',()=>{
  const args=shardArgs('coverage',1);
  assert.equal(isHostedCoverageCollector(args,{}),false);
  assert.equal(isHostedCoverageCollector([...args,'src/sample.test.ts'],{GITHUB_JOB:'collect'}),false);
  assert.equal(isHostedCoverageCollector(['--coverage','--merge-reports=.vitest-reports'],{GITHUB_JOB:'collect'}),false);
  assert.throws(()=>isHostedCoverageCollector(args,{GITHUB_JOB:'collect'}),/authorized GitHub/);
});

test("only exact discovery can use verified planner or aggregate identity", () => {
  const args = ["list", "--filesOnly", "--json=proof/discovery.json"];
  const env = {GITHUB_ACTIONS:"true", GITHUB_JOB:"plan", GITHUB_EVENT_NAME:"pull_request"};
  assert.equal(isHostedInventoryDiscovery(args, env, (mode, context) => {
    assert.equal(mode, "coverage");
    assert.equal(context, env);
  }), true);
  assert.equal(isHostedInventoryDiscovery(args, {...env,GITHUB_JOB:"tests"}, mode => assert.equal(mode,"tests")), true);
  assert.equal(isHostedInventoryDiscovery(args, {...env,GITHUB_JOB:"collect"}), false);
  assert.equal(isHostedInventoryDiscovery(args, {}), false);
  assert.equal(isHostedInventoryDiscovery(["run", ...args], env), false);
  assert.equal(isHostedInventoryDiscovery([...args, "src/sample.test.ts"], env), false);
  assert.throws(() => isHostedInventoryDiscovery(args, env), /authorized GitHub/);
  assert.equal(evaluateEpic32TestBoundary({branch:"codex/epic-32-final-gate-example",args:[]}).allowed, false);
});
