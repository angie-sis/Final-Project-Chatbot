document.addEventListener('DOMContentLoaded', () => {
	const form = document.getElementById('chat-form');
	const input = document.getElementById('user-input');
	const chatBox = document.getElementById('chat-box');
	const quickActionButtons = document.querySelectorAll('[data-prompt]');

	if (!form || !input || !chatBox) {
		console.error('Chat UI elements not found.');
		return;
	}

	const welcomeMessage = createMessageElement(
		'model',
		'Silakan kirim pesan. Learn.ai akan menjawab lewat Gemini.'
	);
	chatBox.appendChild(welcomeMessage);

	const conversation = [];
	const memoryKey = 'nara-study-memory';
	const studyMemory = loadStudyMemory();

	function loadStudyMemory() {
		try {
			const raw = window.localStorage.getItem(memoryKey);
			if (!raw) {
				return { preferredStyle: 'santai tapi jelas', topics: [], lastGoal: '' };
			}

			const parsed = JSON.parse(raw);
			return {
				preferredStyle: typeof parsed.preferredStyle === 'string' ? parsed.preferredStyle : 'santai tapi jelas',
				topics: Array.isArray(parsed.topics) ? parsed.topics : [],
				lastGoal: typeof parsed.lastGoal === 'string' ? parsed.lastGoal : '',
			};
		} catch {
			return { preferredStyle: 'santai tapi jelas', topics: [], lastGoal: '' };
		}
	}

	function saveStudyMemory() {
		window.localStorage.setItem(memoryKey, JSON.stringify(studyMemory));
	}

	function rememberTopic(messageText) {
		const topic = messageText.split(':').pop().trim().slice(0, 80);
		if (!topic) {
			return;
		}

		const normalized = topic.toLowerCase();
		if (!studyMemory.topics.some((item) => item.toLowerCase() === normalized)) {
			studyMemory.topics.unshift(topic);
			studyMemory.topics = studyMemory.topics.slice(0, 5);
		}
		studyMemory.lastGoal = topic;
		saveStudyMemory();
	}

	function scrollChatToBottom() {
		chatBox.scrollTop = chatBox.scrollHeight;
	}

	function createMessageElement(role, text) {
		const message = document.createElement('div');
		message.className = `chat-message chat-message--${role}`;
		message.textContent = text;
		return message;
	}

	function addMessage(role, text) {
		const messageElement = createMessageElement(role, text);
		chatBox.appendChild(messageElement);
		scrollChatToBottom();
		return messageElement;
	}

	function setMessageText(messageElement, text) {
		if (messageElement) {
			messageElement.textContent = text;
			scrollChatToBottom();
		}
	}

	async function sendMessage(messageText) {
		conversation.push({ role: 'user', text: messageText });
		rememberTopic(messageText);

		const thinkingMessage = addMessage('model', 'Thinking...');
		const submitButton = form.querySelector('button[type="submit"]');

		if (submitButton) {
			submitButton.disabled = true;
		}

		try {
			const response = await fetch('/api/chat', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({
					message: messageText,
					conversation,
					memory: studyMemory,
				}),
			});

			if (!response.ok) {
				const errorData = await response.json().catch(() => null);
				throw new Error(errorData?.error || 'Server responded with a non-OK status.');
			}

			const data = await response.json().catch(() => null);
			const aiReply = data && typeof data.reply === 'string' ? data.reply.trim() : '';

			if (!aiReply) {
				setMessageText(thinkingMessage, 'Sorry, no response received.');
				return;
			}

			setMessageText(thinkingMessage, aiReply);
			conversation.push({ role: 'model', text: aiReply });
		} catch (error) {
			console.error('Failed to get response from server:', error);
			setMessageText(thinkingMessage, error instanceof Error ? error.message : 'Failed to get response from server.');
		} finally {
			if (submitButton) {
				submitButton.disabled = false;
			}
		}
	}

	input.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			form.requestSubmit();
		}
	});

	quickActionButtons.forEach((button) => {
		button.addEventListener('click', () => {
			const prompt = button.getAttribute('data-prompt') || '';
			input.focus();
			input.value = prompt;
			input.setSelectionRange(input.value.length, input.value.length);
		});
	});

	form.addEventListener('submit', (event) => {
		event.preventDefault();

		const messageText = input.value.trim();
		if (!messageText) {
			return;
		}

		addMessage('user', messageText);
		input.value = '';
		input.focus();

		void sendMessage(messageText);
	});
});
