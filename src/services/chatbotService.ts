import axios from 'axios';

const CHATBOT_API_URL  = import.meta.env.VITE_CHATBOT_API_URL ;


export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: Date;
}

export interface ChatRequest {
  question: string;
}

export interface ChatResponse {
  answer: string;
}

/**
 * Send a message to the chatbot API
 * @param question - The user's question/message
 * @returns The chatbot's response
 */
export const sendChatMessage = async (
  question: string
): Promise<ChatResponse> => {
  try {
    const requestData: ChatRequest = {
      question,
    };

    const response = await axios.post<ChatResponse>(CHATBOT_API_URL, requestData, {
      headers: {
        'Content-Type': 'application/json',
      },
      timeout: 30000, // 30 second timeout
    });

    return response.data;
  } catch (error: any) {
    console.error('Chatbot API error:', error);

    if (error.response) {
      throw new Error(
        error.response.data?.message ||
        error.response.data?.error ||
        `Server error: ${error.response.status}`
      );
    } else if (error.request) {
      throw new Error('Unable to connect to chatbot. Please check your connection.');
    } else {
      throw new Error(error.message || 'An unexpected error occurred');
    }
  }
};
