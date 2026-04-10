import React, { useState, useRef, useEffect } from 'react';
import {
    Box, Typography, IconButton, TextField, InputAdornment, Paper, Fade, Avatar, keyframes
} from '@mui/material';
import {
    Close as CloseIcon,
    Send as SendIcon,
    SmartToy as BotIcon,
} from '@mui/icons-material';
import { sendChatMessage } from '../../services/chatbotService';
import type { ChatMessage } from '../../services/chatbotService';
import { lt } from '../ui/right-panel/theme';


interface AIChatbotProps {
    open: boolean;
    onClose: () => void;
}

const pulseAnimation = keyframes`
  0% { transform: scale(0.8); opacity: 0.5; }
  50% { transform: scale(1); opacity: 1; }
  100% { transform: scale(0.8); opacity: 0.5; }
`;

function BotAvatar() {
    return (
        <Avatar sx={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: `1.5px solid ${lt.accent}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            bgcolor: lt.sectionBg,
            color: lt.accent,
        }}>
            <BotIcon sx={{ fontSize: 20 }} />
        </Avatar>
    );
}

function BotMessage({ text }: { text: string }) {
    return (
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1.5 }}>
            <BotAvatar />
            <Box sx={{
                background: lt.inputBg,
                borderRadius: '4px 16px 16px 16px',
                px: 2,
                py: 1.2,
                maxWidth: '80%',
                boxShadow: lt.sectionBoxShadow,
            }}>
                <Typography sx={{ fontSize: '0.85rem', color: lt.floorItemText, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                    {text}
                </Typography>
            </Box>
        </Box>
    );
}

function UserMessage({ text }: { text: string }) {
    return (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
            <Box sx={{
                background: lt.accent,
                borderRadius: '16px 16px 4px 16px',
                px: 2,
                py: 1.2,
                maxWidth: '80%',
                boxShadow: `0 2px 4px rgba(${lt.accentRgb}, 0.2)`,
            }}>
                <Typography sx={{ fontSize: '0.85rem', color: lt.sectionBg, lineHeight: 1.5 }}>
                    {text}
                </Typography>
            </Box>
        </Box>
    );
}

// ============================================
// Main Component
// ============================================

export const AIChatbot: React.FC<AIChatbotProps> = ({ open, onClose }) => {
    const [messages, setMessages] = useState<ChatMessage[]>([
        {
            role: 'assistant',
            content: 'Welcome to zlendo realty support. How can I assist you today?',
            timestamp: new Date(),
        },
    ]);
    const [inputValue, setInputValue] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Auto-scroll to bottom
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isLoading]);

    const handleSend = async () => {
        const text = inputValue.trim();
        if (!text || isLoading) return;

        const userMsg: ChatMessage = {
            role: 'user',
            content: text,
            timestamp: new Date(),
        };

        setMessages(prev => [...prev, userMsg]);
        setInputValue('');
        setIsLoading(true);

        try {
            const response = await sendChatMessage(text);
            const assistantMsg: ChatMessage = {
                content: response.answer,
                role: 'assistant',
                timestamp: new Date(),
            };
            setMessages(prev => [...prev, assistantMsg]);
        } catch (err: any) {
            const errorMsg: ChatMessage = {
                content: `Sorry, I encountered an error: ${err.message || 'Please try again.'}`,
                role: 'assistant',
                timestamp: new Date(),
            };
            setMessages(prev => [...prev, errorMsg]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    return (
        <Fade in={open} timeout={250}>
            <Paper
                elevation={12}
                sx={{
                    position: 'fixed',
                    bottom: { xs: 80, sm: 85, md: 90 },
                    left: { xs: 60, sm: 65, md: 70 },
                    width: { xs: 300, sm: 330, md: 350 },
                    height: { xs: 400, sm: 440, md: 480 },
                    borderRadius: '20px',
                    overflow: 'hidden',
                    display: open ? 'flex' : 'none',
                    flexDirection: 'column',
                    zIndex: 1500,
                    boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
                    border: `1px solid ${lt.border}`,
                    bgcolor: lt.sectionBg,
                }}
            >
                {/* Header */}
                <Box sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    px: 2,
                    py: 1.5,
                    background: `linear-gradient(135deg, ${lt.accent} 0%, ${lt.headerColor} 100%)`,
                    color: lt.sectionBg,
                    flexShrink: 0,
                }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
                        <BotIcon sx={{ fontSize: 22 }} />
                        <Typography sx={{ fontWeight: 700, fontSize: '0.95rem', letterSpacing: '0.2px' }}>
                            Zlendo Realty Chatbot
                        </Typography>
                    </Box>
                    <IconButton
                        size="small"
                        onClick={onClose}
                        sx={{ color: lt.sectionBg, '&:hover': { background: 'rgba(255,255,255,0.15)' } }}
                    >
                        <CloseIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                </Box>

                {/* Messages Container */}
                <Box sx={{
                    flex: 1,
                    overflowY: 'auto',
                    p: 2,
                    background: lt.sectionBg,
                    display: 'flex',
                    flexDirection: 'column',
                    '&::-webkit-scrollbar': { width: '4px' },
                    '&::-webkit-scrollbar-thumb': { background: lt.footerBorder, borderRadius: '4px' },
                }}>
                    {messages.map((message, index) => (
                        message.role === 'assistant'
                            ? <BotMessage key={index} text={message.content} />
                            : <UserMessage key={index} text={message.content} />
                    ))}

                    {isLoading && (
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1.5 }}>
                            <BotAvatar />
                            <Box sx={{
                                background: lt.inputBg,
                                borderRadius: '4px 16px 16px 16px',
                                px: 2, py: 1.5,
                                display: 'flex', gap: 0.5,
                                height: 32, alignItems: 'center'
                            }}>
                                {[0, 1, 2].map(i => (
                                    <Box key={i} sx={{
                                        width: 6, height: 6, borderRadius: '50%', background: lt.textMuted,
                                        animation: `${pulseAnimation} 1.2s infinite ease-in-out`,
                                        animationDelay: `${i * 0.2}s`
                                    }} />
                                ))}
                            </Box>
                        </Box>
                    )}
                    <div ref={messagesEndRef} />
                </Box>

                {/* Input Container */}
                <Box sx={{
                    p: 1.5,
                    borderTop: `1px solid ${lt.footerBorder}`,
                    background: lt.sectionBg,
                    flexShrink: 0,
                }}>
                    <TextField
                        fullWidth
                        placeholder="Enter your message..."
                        value={inputValue}
                        onChange={e => setInputValue(e.target.value)}
                        onKeyDown={handleKeyDown}
                        disabled={isLoading}
                        variant="outlined"
                        size="small"
                        InputProps={{
                            endAdornment: (
                                <InputAdornment position="end">
                                    <IconButton
                                        onClick={handleSend}
                                        disabled={!inputValue.trim() || isLoading}
                                        size="small"
                                        sx={{ color: inputValue.trim() ? lt.accent : lt.sliderTrack }}
                                    >
                                        <SendIcon sx={{ fontSize: 18 }} />
                                    </IconButton>
                                </InputAdornment>
                            ),
                        }}
                        sx={{
                            '& .MuiOutlinedInput-root': {
                                borderRadius: '25px',
                                background: lt.floorItemBg,
                                '& fieldset': { borderColor: lt.inputBorder },
                                '&:hover fieldset': { borderColor: `${lt.accent}66` },
                                '&.Mui-focused fieldset': { borderColor: lt.accent },
                            },
                        }}
                    />
                </Box>
            </Paper>
        </Fade>
    );
};
