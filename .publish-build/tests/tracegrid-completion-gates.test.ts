import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import RequirementCompletionGates from '../components/tracegrid/components/planner/RequirementCompletionGates';

const { window, document } = parseHTML('<html><body></body></html>');
Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true, HTMLElement: window.HTMLElement, Event: window.Event, Node: window.Node });

async function mount(requirements: { id: string; title: string; owner: string; status: string }[] = []) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  await act(async () => { root.render(createElement(RequirementCompletionGates, { requirements })); });
  return {
    container,
    unmount: () => act(async () => { root.unmount(); container.remove(); }),
  };
}

function reactProps(node: Element): { onChange?: (event: { target: HTMLSelectElement; currentTarget: HTMLSelectElement }) => void; onClick?: () => void } {
  const key = Object.keys(node).find(name => name.startsWith('__reactProps'));
  return key ? (node as unknown as Record<string, { onChange?: (event: { target: HTMLSelectElement; currentTarget: HTMLSelectElement }) => void; onClick?: () => void }>)[key] : {};
}

function choose(select: HTMLSelectElement, value: string) {
  const props = reactProps(select);
  if (!props.onChange) throw new Error(`missing onChange; keys=${Object.keys(select).join(',')}`);
  props.onChange({ target: { value } as HTMLSelectElement, currentTarget: select });
}

test('a gate decision is not preselected and a choice can be submitted when no requirement is assigned', async () => {
  const page = await mount();
  const select = page.container.querySelector('select');
  const submit = [...page.container.querySelectorAll('button')].find(button => button.textContent === 'Submit decision');
  assert.ok(select);
  assert.equal(select.value, '');
  assert.equal(submit instanceof window.HTMLButtonElement && submit.disabled, true);
  assert.doesNotMatch(page.container.textContent ?? '', /Decision recorded/);
  assert.match(page.container.textContent ?? '', /0\/0 approved/);
  await act(async () => { choose(select, 'Approved'); });
  assert.equal(select.value, 'Approved');
  assert.match(page.container.textContent ?? '', /Decision recorded: Approved/);
  assert.match(page.container.textContent ?? '', /0\/0 approved/);
  assert.equal(submit instanceof window.HTMLButtonElement && submit.disabled, false);
  await act(async () => { reactProps(submit!).onClick?.(); });
  assert.equal(select.value, 'Approved');
  assert.match(page.container.textContent ?? '', /Decision recorded: Approved/);
  await page.unmount();
});

test('submitting a decision updates the assigned requirement gate', async () => {
  const page = await mount([{ id: 'req-1', title: 'Ferry notices', owner: 'Browser Collector', status: 'Active' }]);
  const select = page.container.querySelector('select');
  assert.ok(select);
  assert.equal(select.value, 'Pending');
  assert.match(page.container.textContent ?? '', /0\/1 approved/);
  assert.match(page.container.textContent ?? '', /Ferry notices/);
  assert.match(page.container.textContent ?? '', /Browser Collector/);
  await act(async () => { choose(select!, 'Blocked'); });
  assert.equal(select.value, 'Blocked');
  assert.match(page.container.textContent ?? '', /0\/1 approved/);
  assert.match(page.container.textContent ?? '', /Decision recorded: Blocked/);
  await act(async () => { choose(select!, 'Approved'); });
  assert.equal(select.value, 'Approved');
  assert.match(page.container.textContent ?? '', /1\/1 approved/);
  await page.unmount();
});
