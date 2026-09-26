export async function callTeableAi(payload) {
  const response = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const result = await response.json();

  if (!response.ok || !result.data) {
    throw new Error(result.error || 'Teable AI request failed');
  }

  return result.data;
}
