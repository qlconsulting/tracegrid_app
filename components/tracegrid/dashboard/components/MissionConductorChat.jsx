import React, { useEffect, useState } from 'react';
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
const {
  FiCpu,
  FiSend,
  FiZap
} = FiIcons;
const initialMessages = [{
  id: 1,
  role: 'conductor',
  text: 'Mission Conductor online.\n• 8 active collection drops\n• 3 coverage gaps detected\n• Intelligence stream nominal'
}];
const baselineMessage = {
  id: 'system-baseline',
  role: 'conductor',
  text: 'System Online. Awaiting active mission initialization to begin briefings.'
};
function MissionConductorChat({
  messages,
  onMessagesChange,
  connection = 'disconnected'
}) {
  const [localMessages, setLocalMessages] = useState(initialMessages);
  const [draft, setDraft] = useState('');
  const isLoading = connection === 'connecting';
  const isConnected = connection === 'connected';
  const visibleMessages = isConnected ? messages?.length ? messages : localMessages : [baselineMessage];
  useEffect(() => {
    if (!isConnected && messages?.length && onMessagesChange && !(messages.length === 1 && messages[0].id === baselineMessage.id)) {
      onMessagesChange([baselineMessage]);
    }
  }, [isConnected, messages, onMessagesChange]);
  const handleSubmit = event => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !isConnected) return;
    const timestamp = Date.now();
    const nextMessages = [...visibleMessages, {
      id: timestamp,
      role: 'operator',
      text: message
    }, {
      id: timestamp + 1,
      role: 'conductor',
      text: 'RFI received and queued.\n• Scope: Mission intelligence\n• Priority: Standard\n• Next action: Conductor analysis'
    }];
    setLocalMessages(nextMessages);
    onMessagesChange?.(nextMessages);
    setDraft('');
  };
  return <section className="conductor-chat" aria-labelledby="conductor-chat-title">
      <header className="conductor-chat-header">
        <div className="conductor-chat-title">
          <span className={`conductor-status ${isLoading ? 'connection-loading' : ''}`}><i /></span>
          <div>
            <span className="eyebrow">MISSION CONDUCTOR AI</span>
            <h2 id="conductor-chat-title">Conductor Comms</h2>
          </div>
        </div>
        <SafeIcon icon={FiCpu} className="conductor-icon" />
      </header>

      <div className="conductor-messages" aria-live="polite">
        {visibleMessages.map(message => <article className={`conductor-message ${message.role}`} key={message.id}>
            <span className="conductor-message-label">
              {message.role === 'operator' ? 'OPERATOR' : 'CONDUCTOR'}
            </span>
            <div>
              {message.text.split('\n').map((line, index) => <span className={line.startsWith('•') ? 'conductor-bullet' : ''} key={`${message.id}-${index}`}>
                  {line}
                </span>)}
            </div>
          </article>)}
      </div>

      <div className="conductor-prompts">
        <button type="button" onClick={() => setDraft('Provide a mission update')} disabled={!isConnected}>
          <SafeIcon icon={FiZap} /> Mission update
        </button>
        <button type="button" onClick={() => setDraft('Submit an RFI request')} disabled={!isConnected}>
          Submit RFI
        </button>
      </div>

      <form className="conductor-composer" onSubmit={handleSubmit}>
        <input value={draft} onChange={event => setDraft(event.target.value)} placeholder={isLoading ? 'Connecting to Mission Conductor...' : isConnected ? 'Message Mission Conductor...' : 'Awaiting active mission...'} aria-label="Message Mission Conductor" disabled={!isConnected} />
        <button type="submit" aria-label="Send message" disabled={!isConnected}>
          <SafeIcon icon={FiSend} />
          <span>Send</span>
        </button>
      </form>
    </section>;
}
export default MissionConductorChat;
