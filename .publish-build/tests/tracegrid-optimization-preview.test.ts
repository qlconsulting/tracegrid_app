import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyMission} from '../lib/tracegrid/intelligence-types';
import {buildOptimization} from '../lib/tracegrid/intake/mission-optimize';
import {optimizationPreview} from '../lib/tracegrid/intake/optimization-preview';

test('visible optimization follows the current objective and source scope without exposing execution providers',()=>{
 const mission={...emptyMission,name:'Ferry service',description:'Assess ferry service in Seattle to identify alternate routes.',sourceScope:{mode:'selected' as const,sources:['web' as const,'us-media' as const],explicit:true}};
 const before=structuredClone(mission);const optimization=buildOptimization(mission,{connectedMcp:['rtrvr-mcp']})!;assert(optimization);
 const preview=optimizationPreview(optimization);assert(preview.lanes.length);assert.match(preview.scope!,/U.S. national media/);assert.match(preview.scope!,/Web/);assert.doesNotMatch(JSON.stringify(preview),/rtrvr|notte|MCP|schema|api/i);assert.deepEqual(mission,before);
 const changed=buildOptimization({...mission,description:'Assess ferry service in Portland to compare alternate routes.'})!;assert.match(optimizationPreview(changed).endstate,/Portland/);
 const narrow=optimizationPreview(buildOptimization({...mission,sourceScope:{mode:'selected',sources:['academic'],explicit:true}})!);assert.match(narrow.scope!,/Academic journals/);assert.doesNotMatch(narrow.scope!,/national media/);
});
