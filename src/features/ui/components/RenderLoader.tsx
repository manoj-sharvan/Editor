import React from "react";
import { Box, Typography, CircularProgress } from "@mui/material";
import styled from "@emotion/styled";
import { keyframes } from "@emotion/react";
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { Camera, Layers, CheckCircle } from 'lucide-react';

// Keyframes for the scanning/loading effect
const pulseAnimation = keyframes`
  0% { opacity: 0.6; transform: scale(0.98); }
  50% { opacity: 1; transform: scale(1.02); }
  100% { opacity: 0.6; transform: scale(0.98); }
`;

const scanAnimation = keyframes`
  0% { transform: translateY(-100%); }
  100% { transform: translateY(200%); }
`;

const LoaderOverlay = styled(Box)`
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100vh;
  background-color: rgba(255, 255, 255, 0.2);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  z-index: 12000;
  backdrop-filter: blur(12px);
`;

const ImageContainer = styled(Box)`
  width: 140px;
  height: 140px;
  background: white;
  border-radius: 24px;
  display: flex;
  justify-content: center;
  align-items: center;
  position: relative;
  overflow: hidden;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.08);
  margin-bottom: 40px;
  border: 1px solid rgba(0,0,0,0.05);
`;

const ScanLine = styled(Box)`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 50%;
  background: linear-gradient(to bottom, transparent, rgba(41, 176, 161, 0.3), transparent);
  animation: ${scanAnimation} 2s linear infinite;
`;

const PlaceholderIcon = styled(Box)`
  color: #ccc;
  animation: ${pulseAnimation} 2s ease-in-out infinite;
`;

const StepItem = styled(Box)<{ $active?: boolean; $completed?: boolean }>`
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 12px 24px;
    border-radius: 12px;
    transition: all 0.3s ease;
    width: 280px;
    background: ${props => props.$active ? 'rgba(41, 176, 161, 0.08)' : 'transparent'};
    opacity: ${props => (props.$active || props.$completed) ? 1 : 0.4};
    border: 1px solid ${props => props.$active ? 'rgba(41, 176, 161, 0.2)' : 'transparent'};
`;

export type RenderStep = 'SCREENSHOT' | 'RENDER' | 'AI_RENDER';

interface RenderLoaderProps {
    loading?: boolean;
    currentStep: RenderStep;
    type: 'REALISTIC' | 'AI';
}

const RenderLoader: React.FC<RenderLoaderProps> = ({
    loading = false,
    currentStep = 'SCREENSHOT',
    type
}) => {
    if (!loading) return null;

    const steps = [
        { id: 'SCREENSHOT' as RenderStep, label: 'Capturing Scene', icon: Camera },
        { id: 'RENDER' as RenderStep, label: 'Processing Geometry', icon: Layers },
        ...(type === 'AI' ? [{ id: 'AI_RENDER' as RenderStep, label: 'AI Enhancement', icon: AutoAwesomeIcon }] : []),
    ];

    const getStepStatus = (id: RenderStep) => {
        const currentIndex = steps.findIndex(s => s.id === currentStep);
        const stepIndex = steps.findIndex(s => s.id === id);
        
        if (stepIndex < currentIndex) return 'completed';
        if (stepIndex === currentIndex) return 'active';
        return 'pending';
    };

    return (
        <LoaderOverlay>
            <ImageContainer>
                <PlaceholderIcon>
                    <AutoAwesomeIcon sx={{ fontSize: 64, color: '#29B0A1' }} />
                </PlaceholderIcon>
                <ScanLine />
            </ImageContainer>

            <Typography
                variant="h5"
                sx={{
                    color: '#1a1a1a',
                    fontWeight: 800,
                    textAlign: 'center',
                    mb: 4,
                    letterSpacing: '-0.02em'
                }}
            >
                {type === 'AI' ? 'Architectural AI Render' : 'Cloud realistic Render'}
            </Typography>

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {steps.map((step) => {
                    const status = getStepStatus(step.id);
                    const Icon = step.icon;

                    return (
                        <StepItem key={step.id} $active={status === 'active'} $completed={status === 'completed'}>
                            <Box sx={{ 
                                width: 32, 
                                height: 32, 
                                borderRadius: '50%', 
                                display: 'flex', 
                                alignItems: 'center', 
                                justifyContent: 'center',
                                bgcolor: status === 'completed' ? '#29B0A1' : (status === 'active' ? 'white' : 'rgba(0,0,0,0.05)'),
                                border: status === 'active' ? '2px solid #29B0A1' : 'none',
                                color: status === 'completed' ? 'white' : (status === 'active' ? '#29B0A1' : '#ccc')
                            }}>
                                {status === 'completed' ? <CheckCircle size={18} /> : (status === 'active' ? <CircularProgress size={16} thickness={6} sx={{ color: '#29B0A1' }} /> : <Icon size={18} />)}
                            </Box>
                            <Box>
                                <Typography variant="body1" sx={{ 
                                    fontWeight: status === 'active' ? 700 : 500,
                                    color: status === 'active' ? '#29B0A1' : (status === 'completed' ? '#1a1a1a' : '#999')
                                }}>
                                    {step.label}
                                </Typography>
                            </Box>
                        </StepItem>
                    );
                })}
            </Box>

            <Typography
                variant="body2"
                sx={{
                    color: '#888',
                    mt: 6,
                    textAlign: 'center',
                    maxWidth: 320,
                    lineHeight: 1.6
                }}
            >
                Please keep this window open while we optimize your visualization.
            </Typography>
        </LoaderOverlay>
    );
};

export default RenderLoader;
