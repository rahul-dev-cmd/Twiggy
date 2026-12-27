import type { Metadata } from 'next';
import { ChatView } from '@/components/chat/ChatView';

export const metadata: Metadata = {
  title: 'Order with Genie — Twiggy',
  description: 'Chat with Genie to discover safe dishes, preview your cart, and track orders.',
};

export default function ChatPage() {
  return <ChatView />;
}
