import React, { useState, useEffect, useMemo } from 'react';
import {
    Box,
    CircularProgress,
    Pagination,
    Typography,
    styled
} from '@mui/material';
import { Collections, SearchOff } from '@mui/icons-material';
import CommonDialog from '../../../components/CommonDialog';
import { useGalleryStore } from '../../../store/galleryStore';
import { getFullImageUrl } from '../../../core/utils/imageUtils';

interface GalleryPickerDialogProps {
    open: boolean;
    onClose: () => void;
    onSelect: (url: string) => void;
    projectId?: number | string;
}

const PAGE_SIZE = 4;

const ImageGrid = styled(Box)(({ theme }) => ({
    display: 'grid',
    gridTemplateColumns: 'repeat(1, 1fr)',
    gap: theme.spacing(2),
    padding: theme.spacing(1),
}));

const ImageCard = styled(Box)(({ theme: _theme }) => ({
    position: 'relative',
    height: 180,
    width: '100%',
    borderRadius: '12px',
    overflow: 'hidden',
    border: '1px solid #E2E8F0',
    cursor: 'pointer',
    transition: 'all 0.2s ease-in-out',
    '&:hover': {
        transform: 'translateY(-2px)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
        borderColor: '#1E8F82',
    }
}));

const GalleryPickerDialog: React.FC<GalleryPickerDialogProps> = ({
    open,
    onClose,
    onSelect,
    projectId
}) => {
    const { items, isLoading, fetchAndMapAllItems } = useGalleryStore();
    const [page, setPage] = useState(1);

    useEffect(() => {
        if (open && projectId) {
            fetchAndMapAllItems(projectId);
        }
    }, [open, projectId, fetchAndMapAllItems]);

    // Filter items based on category if needed, but for hero selection we usually want screenshots or renders
    const filteredItems = useMemo(() => {
        return items.filter(item => item.type === 'image');
    }, [items]);

    useEffect(() => {
        if (open) {
            setPage(1);
        }
    }, [open]);

    const totalCount = filteredItems.length;
    const startIndex = (page - 1) * PAGE_SIZE;
    const paginatedItems = filteredItems.slice(startIndex, startIndex + PAGE_SIZE);

    const handlePageChange = (_event: React.ChangeEvent<unknown>, value: number) => {
        setPage(value);
    };

    return (
        <CommonDialog
            show={open}
            onHide={onClose}
            header={`Project Gallery (${filteredItems.length})`}
            headerSecoundaryNode={<Collections sx={{ color: '#1E8F82', ml: 1, fontSize: 20 }} />}
            maxWidth="xs"
            contentNode={
                <Box sx={{
                    minHeight: '400px',
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    maxWidth: '320px',
                    margin: '0 auto'
                }}>
                    {isLoading ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8, flex: 1, alignItems: 'center' }}>
                            <CircularProgress sx={{ color: '#1E8F82' }} />
                        </Box>
                    ) : filteredItems.length > 0 ? (
                        <>
                            <Box sx={{ flex: 1, overflowY: 'auto', mb: 2 }}>
                                <ImageGrid>
                                    {paginatedItems.map((item) => (
                                        <ImageCard key={item.id} onClick={() => onSelect(getFullImageUrl(item.url))}>
                                            <img
                                                src={getFullImageUrl(item.thumbnailUrl)}
                                                alt={item.name}
                                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                            />
                                            <Box sx={{
                                                position: 'absolute',
                                                bottom: 0,
                                                left: 0,
                                                right: 0,
                                                padding: '8px',
                                                background: 'linear-gradient(transparent, rgba(0,0,0,0.7))',
                                                color: 'white'
                                            }}>
                                                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                                                    {item.name}
                                                </Typography>
                                            </Box>
                                        </ImageCard>
                                    ))}
                                </ImageGrid>
                            </Box>

                            {totalCount > PAGE_SIZE && (
                                <Box sx={{ mt: 'auto', display: 'flex', justifyContent: 'center', pt: 2, borderTop: '1px solid #E5E7EB' }}>
                                    <Pagination
                                        count={Math.ceil(totalCount / PAGE_SIZE)}
                                        page={page}
                                        onChange={handlePageChange}
                                        size="small"
                                        sx={{
                                            '& .MuiPaginationItem-root.Mui-selected': {
                                                backgroundColor: '#1E8F82',
                                                color: 'white',
                                                '&:hover': {
                                                    backgroundColor: '#178072',
                                                }
                                            }
                                        }}
                                    />
                                </Box>
                            )}
                        </>
                    ) : (
                        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, py: 4 }}>
                            <SearchOff sx={{ fontSize: 48, color: '#CBD5E1', mb: 2 }} />
                            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                                No images found in gallery
                            </Typography>
                        </Box>
                    )}
                </Box>
            }
        />
    );
};

export default GalleryPickerDialog;
