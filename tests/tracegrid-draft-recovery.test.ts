import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draftContentKey, recoverableDraft } from '../lib/tracegrid/intake/draft';
import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';

const url = 'https://www.cbsnews.com/live-updates/trump-iran-war-us-midterm-elections-troops-deployment/';
const text = 'Senior administration officials met at Camp David on Saturday to discuss the regional conflict and troop deployments.';
const blankTab: Mission = { ...emptyMission, supportingMaterial: '', intake: { axiomEnabled: false, sourceDrafts: { tab: 'url', purpose: 'source-material', url: '', text: '', request: '' }, humanFields: [], autoFields: [] } };
const ingested: Mission = {
  ...blankTab,
  contentSource: { kind: 'url', name: 'Live Updates', url, resolvedUrl: url, text, extractionMethod: 'public-page', inputPurpose: 'source-material' },
  supportingMaterial: text,
  intake: { ...blankTab.intake!, sourceDrafts: { tab: 'url', purpose: 'source-material', url, text: '', request: '' }, sourceRequest: { url, requestId: '7c0bdbd4-5f08-4f4e-9d8c-6f1f4cbb2f11' } },
};

test('a blank copy is never offered, even when it carries a selected tab or empty locks', () => {
  assert.equal(recoverableDraft(emptyMission), false);
  assert.equal(recoverableDraft(blankTab), false);
  assert.equal(recoverableDraft(blankTab, emptyMission), false);
  assert.equal(draftContentKey({ ...emptyMission, keywords: [], focus: [], features: {} }), draftContentKey(emptyMission));
});

test('ingested material, entered values, chat and deliberate clears are offered until the saved draft holds them', () => {
  assert.equal(recoverableDraft(ingested), true);
  assert.equal(recoverableDraft(ingested, emptyMission), true);
  assert.equal(recoverableDraft(ingested, ingested), false);
  assert.equal(recoverableDraft({ ...ingested, intake: { ...ingested.intake!, autoFields: ['focus'], sourceReviewId: 'b61fbc71-2f9a-4c14-9aad-b8b640195d7e' } }, ingested), false);
  assert.equal(recoverableDraft({ ...emptyMission, name: 'Ferry disruption watch' }, emptyMission), true);
  assert.equal(recoverableDraft({ ...emptyMission, intake: { axiomEnabled: false, draft: 'Assess ferry outages in Seattle next week.' } }), true);
  assert.equal(recoverableDraft({ ...emptyMission, intake: { axiomEnabled: false, humanFields: ['name'] } }), true);
});
