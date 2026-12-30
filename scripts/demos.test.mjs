import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkDemos} from '../scripts/prepare-data.mjs';

test('same-task demos are optional and tied to the submitted edition', () => {
  const catalog={benchmarks:[{id:'files',example:{taskId:'open'}}]};
  const files=[{report:{id:'run',version:'v2.0.0',benchmarks:[{id:'files',providers:[{id:'a'},{id:'b'}]}]}}];
  const demo={taskId:'open',kind:'measured',version:'v2.0.0'};
  const link={url:'https://video.example.org/run',label:'Demo',demo};
  const check=(links)=>checkDemos(catalog,files,{run:{a:{links}}});
  assert.deepEqual(check([]),['files/open: a, b']);
  assert.deepEqual(check([{label:'Paper',url:link.url}]),check([]));
  assert.deepEqual(check([link]),['files/open: b']);
  assert.deepEqual(check([{...link,demo:{...demo,kind:'replay'}}]),['files/open: b']);
  for(const change of [{taskId:'save'},{version:'v1.0.0'},{kind:'simulated'}]){
    assert.throws(()=>check([{...link,demo:{...demo,...change}}]),/demo/i);
  }
  assert.throws(()=>check([link,link]),/demo/i);
  assert.throws(()=>check([{...link,url:'https://video.example.org/run?token=private'}]),/demo/i);
  catalog.benchmarks[0]={id:'files'};
  assert.deepEqual(check([]),[]);
  assert.throws(()=>check([link]),/demo/i);
  catalog.benchmarks[0].demoTaskId='open';
  assert.deepEqual(check([link]),['files/open: b']);
});
