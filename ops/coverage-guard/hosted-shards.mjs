import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coverageConfigDefaults } from 'vitest/config';
import TestExclude from 'test-exclude';

const require = createRequire(import.meta.url);
const repo = 'kshitijpatne/InfiniDrip';
const version = '2.1.9';
const count = 8;
const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url))).replaceAll('\\', '/');
export const coverageInclude = ['src/**/*.ts'];
export const coverageExclude = ['src/**/*.test.ts', 'src/ui/app.test-support.ts', 'src/**/index.ts', 'src/main.ts'];
const digest = (contents, algorithm = 'sha256') => createHash(algorithm).update(contents).digest('hex');
const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8' }).trim();
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const demand = (condition, message) => { if (!condition) throw Error(message); };
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const canonical = path => {
  const local = relative(root, resolve(root, path)).replaceAll('\\', '/');
  demand(local && !local.startsWith('../') && !isAbsolute(local), 'Path outside checkout: ' + path);
  return local;
};
function uniqueSorted(values) {
  demand(Array.isArray(values) && values.length && new Set(values).size === values.length, 'Empty or duplicate inventory');
  return [...values].sort();
}

export function partition(files) {
  const ordered = uniqueSorted(files).map(file => ({ file, hash: digest('/' + file, 'sha1') }));
  ordered.sort((a,b) => a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0);
  const size = Math.ceil(ordered.length / count);
  return Array.from({length:count}, (_,i) => uniqueSorted(ordered.slice(i * size, (i+1) * size).map(x => x.file)));
}

function identity(mode, env = process.env) {
  demand(env.GITHUB_ACTIONS === 'true' && env.CI === 'true' && env.GITHUB_REPOSITORY === repo && /^\d+$/.test(env.GITHUB_RUN_ID) && /^\d+$/.test(env.GITHUB_RUN_ATTEMPT), 'Expected authorized GitHub workflow execution');
  const pr = mode === 'coverage';
  demand(pr || mode === 'tests', 'Unknown gate mode');
  const workflow = pr ? 'pr-global-coverage.yml' : 'pages-deployment.yml';
  demand(env.GITHUB_WORKFLOW_REF === repo + '/.github/workflows/' + workflow + '@' + env.GITHUB_REF, 'Unexpected workflow ref');
  demand(pr ? (env.GITHUB_EVENT_NAME === 'pull_request' && /^refs\/pull\/\d+\/merge$/.test(env.GITHUB_REF)) : (['push','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) && env.GITHUB_REF === 'refs/heads/main'), 'Unexpected workflow event');
  const [sha,...parents] = git('rev-list','--parents','-1','HEAD').split(' ');
  demand(sha === env.GITHUB_SHA && git('status','--porcelain','-uno') === '', 'Wrong or modified checkout');
  if (pr) {
    const event = json(env.GITHUB_EVENT_PATH).pull_request;
    demand(event?.base.ref === 'main' && equal(parents,[event.base.sha,event.head.sha]), 'Unexpected merge ancestry');
    demand(!event.head.ref.startsWith('codex/epic-32-') || event.head.ref.startsWith('codex/epic-32-final-gate-'), 'Deferred EPIC-32 coverage');
  }
  demand(process.versions.node.startsWith('22.') && require('vitest/package.json').version === version, 'Unexpected Node/Vitest version');
  return { mode, sha, parents, tree:git('rev-parse','HEAD^{tree}'), lock:digest(readFileSync(resolve(root,'package-lock.json'))), node:process.version, version, root, run:env.GITHUB_RUN_ID, attempt:env.GITHUB_RUN_ATTEMPT };
}

export function shardArgs(mode, index) {
  const args = ['--shard='+index+'/8','--reporter=default','--reporter=json','--outputFile.json=proof/shard-'+index+'-tests.json','--minWorkers=1','--maxWorkers=1'];
  return mode === 'coverage' ? ['--coverage','--reporter=blob','--outputFile.blob=.vitest-reports/blob-'+index+'-8.json',...args] : args;
}

export function isHostedCoverageCollector(args, env = process.env) {
  if (env.GITHUB_JOB !== 'collect' || !args.some(a => /^--shard=[1-8]\/8$/.test(a))) return false;
  const index = Number(args.find(a => /^--shard=[1-8]\/8$/.test(a))[8]);
  if (!equal(args, shardArgs('coverage', index))) return false;
  identity('coverage', env);
  return true;
}

const discoveryArgs = ["list", "--filesOnly", "--json=proof/discovery.json"];

export function isHostedInventoryDiscovery(args, env = process.env, verifyIdentity = identity) {
  if (!equal(args, discoveryArgs) || env.GITHUB_ACTIONS !== "true") return false;
  const mode = ({plan:"coverage", coverage:"coverage", tests:"tests"})[env.GITHUB_JOB];
  if (env.GITHUB_JOB === "plan") {
    verifyIdentity(env.GITHUB_EVENT_NAME === "pull_request" ? "coverage" : "tests", env);
  } else if (env.GITHUB_JOB === "coverage" || env.GITHUB_JOB === "tests") {
    verifyIdentity(mode, env);
  } else return false;
  return true;
}

function instrumentable() {
  const defaults = coverageConfigDefaults;
  return uniqueSorted(new TestExclude({cwd:root, include:coverageInclude, exclude:coverageExclude,
    extension:defaults.extension, excludeNodeModules:true, relativePath:!defaults.allowExternal}).globSync(root).map(canonical));
}

function testNames(report, files) {
  demand(report?.success && report.numFailedTests === 0 && report.numPendingTests === 0 && report.numTodoTests === 0, 'Unsuccessful or skipped tests');
  demand(equal(uniqueSorted(report.testResults.map(result => canonical(result.name))), files), 'Unexpected test-file results');
  const names = report.testResults.flatMap(result => {
    demand(result.status === 'passed' && result.assertionResults.length, 'Missing passing test suite: ' + result.name);
    return result.assertionResults.map(test => {
      demand(test.status === 'passed' && test.fullName && !test.failureMessages?.length, 'Unsuccessful test: ' + test.fullName);
      return canonical(result.name) + '\0' + test.fullName;
    });
  }).sort();
  demand(names.length === report.numTotalTests && names.length === report.numPassedTests, 'Incomplete test counters');
  return names;
}

export function validateProof(plan, records, expected) {
  demand(equal(plan.identity,expected) && equal(plan.parts,partition(plan.files)) && plan.fileDigest === digest(JSON.stringify(plan.files)), 'Plan identity or partition mismatch');
  demand(records.length === count && new Set(records.map(r => r.index)).size === count, 'Missing or duplicate shard');
  for (const record of records) {
    demand(equal(record.identity,expected) && equal(record.files,plan.parts[record.index-1]) && record.exit === 0, 'Failed or mismatched shard '+record.index);
  }
}

export function validateCounters(coverage, summary, expectedFiles) {
  const keys = Object.keys(coverage);
  demand(equal(uniqueSorted(keys.map(canonical)),expectedFiles), 'Missing or extra coverage denominator');
  const totals = require('istanbul-lib-coverage').createCoverageMap(coverage).getCoverageSummary().toJSON();
  for (const metric of ['statements','branches','functions','lines']) {
    const value = totals[metric];
    demand(value.total > 0 && value.covered === value.total && value.skipped === 0 && equal(value,summary.total?.[metric]), 'Incomplete '+metric+' coverage');
  }
  for (const entry of Object.values(coverage)) {
    const counters = [...Object.values(entry.s),...Object.values(entry.f),...Object.values(entry.b).flat()];
    demand(counters.every(n=>Number.isSafeInteger(n) && n>0), 'Uncovered or invalid counter in '+entry.path);
  }
  return totals;
}

function inspectBlob(file, files) {
  // Vitest 2.1.9 encodes the five-item blob using Flatted. Inspect the
  // table entries we need without deserializing circular suite objects.
  const table = json(file);
  const [v, suites, errors,, coverage] = table[0].map(ref => table[Number(ref)]);
  demand(v === version && Array.isArray(suites) && Array.isArray(errors) && !errors.length, 'Invalid blob header or unhandled test errors');
  demand(equal(uniqueSorted(suites.map(ref => canonical(table[Number(table[Number(ref)].filepath)]))),files), 'Unexpected blob test files');
  const entries = coverage && Object.keys(coverage);
  demand(entries?.length && entries.every(key => canonical(key).startsWith('src/')), 'Empty or foreign coverage map');
}

function run(entry,args) {
  const result = spawnSync(process.execPath,[entry,...args],{cwd:root,stdio:'inherit'});
  if(result.error) throw result.error;
  return result.status ?? 1;
}
const guarded = args => run('ops/coverage-guard/run-vitest.mjs',args);
const list = () => {
  demand(run("node_modules/vitest/vitest.mjs", discoveryArgs) === 0, "Vitest discovery failed");
  return uniqueSorted(json("proof/discovery.json").map(entry => canonical(entry.file)));
};
const hashFile = file => digest(readFileSync(file));

function main([operation,mode,indexText]) {
  const bound = identity(mode);
  mkdirSync('proof',{recursive:true});
  if(operation==='plan') {
    demand(run('--test',['ops/coverage-guard/run-vitest.test.mjs','ops/coverage-guard/hosted-shards.test.mjs'])===0,'Guard verification failed');
    const files = list();
    const source = mode==='coverage' ? instrumentable() : [];
    write('proof/plan.json',{identity:bound,files,fileDigest:digest(JSON.stringify(files)),parts:partition(files),source,sourceDigest:digest(JSON.stringify(source))});
  } else if(operation==='collect') {
    const index=Number(indexText);
    demand(/^[1-8]$/.test(indexText),'Invalid shard number');
    const exit=guarded(shardArgs(mode,index));
    const report='proof/shard-'+index+'-tests.json';
    const blob='.vitest-reports/blob-'+index+'-8.json';
    let files=[], reportHash=null, blobHash=null;
    try {
      if(exit===0) {
        files=uniqueSorted(json(report).testResults.map(x=>canonical(x.name)));
        testNames(json(report),files);
        reportHash=hashFile(report);
        if(mode==='coverage') {
          inspectBlob(blob,files);
          blobHash=hashFile(blob);
          copyFileSync(blob,'proof/blob-'+index+'-8.json');
        }
      }
    } finally {
      write('proof/shard-'+index+'.json',{identity:bound,index,exit,files,reportHash,blobHash});
    }
    process.exitCode=exit;
  } else if(operation==='aggregate') {
    const plan=json('inputs/shard-plan/plan.json');
    const files=list();
    demand(equal(plan.files,files),'Discovered test inventory changed');
    const source=mode==='coverage' ? instrumentable() : [];
    demand(equal(plan.source,source) && plan.sourceDigest===digest(JSON.stringify(source)),'Coverage denominator changed');
    const records=Array.from({length:count},(_,i)=>json('inputs/shard-'+(i+1)+'/shard-'+(i+1)+'.json'));
    validateProof(plan,records,bound);
    demand(equal(uniqueSorted(readdirSync('inputs')),uniqueSorted(['shard-plan',...records.map(r=>'shard-'+r.index)])),'Unexpected artifact set');
    if(mode==='coverage') mkdirSync('.vitest-reports');
    const names=records.flatMap(record=>{
      const prefix='inputs/shard-'+record.index+'/';
      const report='shard-'+record.index+'-tests.json';
      const blob='blob-'+record.index+'-8.json';
      const expected=['shard-'+record.index+'.json',report,...(mode==='coverage'?[blob]:[])];
      demand(equal(uniqueSorted(readdirSync(prefix)),uniqueSorted(expected)),'Unexpected artifact files');
      demand(record.reportHash===hashFile(prefix+report),'Test report hash mismatch');
      if(mode==='coverage'){
        demand(record.blobHash===hashFile(prefix+blob),'Blob hash mismatch');
        inspectBlob(prefix+blob,record.files);
        copyFileSync(prefix+blob,'.vitest-reports/'+blob);
      }
      return testNames(json(prefix+report),record.files);
    }).sort();
    const evidence={identity:bound,fileDigest:plan.fileDigest,sourceDigest:plan.sourceDigest,tests:names.length};
    if(mode==='coverage'){
      const exit=guarded(['--coverage','--merge-reports=.vitest-reports','--reporter=default','--reporter=json','--outputFile.json=proof/merged-tests.json','--coverage.reporter=json','--coverage.reporter=json-summary','--coverage.reporter=text']);
      write('proof/merge-exit.json',{exit});
      demand(exit===0,'Merged global coverage gate failed');
      demand(equal(names,testNames(json('proof/merged-tests.json'),files)),'Merged test inventory mismatch');
      evidence.totals=validateCounters(json('coverage/coverage-final.json'),json('coverage/coverage-summary.json'),source);
    }
    write('proof/verified.json',evidence);
  } else throw Error('Expected plan, collect or aggregate');
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main(process.argv.slice(2));
