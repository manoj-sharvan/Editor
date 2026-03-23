import React, { useState } from 'react';
import {
    Box,
    Typography,
    List,
    ListItemButton,
    ListItemText,
    Collapse,
    useTheme
} from '@mui/material';
import {
    ExpandMore as ExpandMoreIcon,
    ChevronRight as ChevronRightIcon,
    Category as CategoryIcon
} from '@mui/icons-material';
import type { Category } from '../../../../services/modelService';
import { useModelStore } from '../../../../store/modelStore';
import { InnerSectionLoader } from '../../../../ui/components/InnerSectionLoader';

interface CategoryItemProps {
    category: Category;
    level?: number;
}

const CategoryItem = React.memo(({ category, level = 0 }: CategoryItemProps) => {
    const theme = useTheme();
    const [open, setOpen] = useState(false);

    const selectedCategoryId = useModelStore(state => state.selectedCategoryId);
    const setSelectedCategory = useModelStore(state => state.setSelectedCategory);

    const activeSubCategories = category.subCategories?.filter(c => c.isActive) || [];
    const hasChildren = activeSubCategories.length > 0;
    const isSelected = selectedCategoryId === String(category.categoryId);

    const handleToggle = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (hasChildren) {
            setOpen(!open);
        }
        setSelectedCategory(String(category.categoryId));
    };

    return (
        <React.Fragment>
            <ListItemButton
                onClick={handleToggle}
                sx={{
                    pl: 2 + level * 2,
                    py: 0.5,
                    backgroundColor: isSelected ? `${theme.palette.primary.main}1A` : 'transparent',
                    borderRight: isSelected ? `3px solid ${theme.palette.primary.main}` : 'none',
                    '&:hover': {
                        backgroundColor: isSelected ? `${theme.palette.primary.main}2A` : 'rgba(0,0,0,0.04)',
                    }
                }}
            >
                {hasChildren && (
                    <Box sx={{ display: 'flex', alignItems: 'center', mr: 1, color: theme.palette.text.secondary }}>
                        {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
                    </Box>
                )}
                {!hasChildren && <Box sx={{ width: 20, mr: 1 }} />} {/* Spacing for leaf nodes */}

                <ListItemText
                    primary={category.categoryName}
                    primaryTypographyProps={{
                        variant: "body2",
                        sx: {
                            fontWeight: isSelected ? 600 : (level === 0 ? 500 : 400),
                            color: isSelected ? theme.palette.primary.main : theme.palette.text.primary,
                            fontSize: level === 0 ? '0.9rem' : '0.85rem'
                        }
                    }}
                />
            </ListItemButton>

            {hasChildren && (
                <Collapse in={open} timeout="auto" unmountOnExit>
                    <List component="div" disablePadding>
                        {activeSubCategories.map((child) => (
                            <CategoryItem key={child.categoryId} category={child} level={level + 1} />
                        ))}
                    </List>
                </Collapse>
            )}
        </React.Fragment>
    );
});

CategoryItem.displayName = 'CategoryItem';

export const CategorySection: React.FC = () => {
    const theme = useTheme();
    const { categories, isCategoriesLoading, selectedCategoryId, setSelectedCategory } = useModelStore();

    if (isCategoriesLoading) {
        return (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                <InnerSectionLoader />
            </Box>
        );
    }

    return (
        <Box sx={{ 
            width: 200, 
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            borderRight: `1px solid ${theme.palette.divider}`, 
              overflowY: 'scroll',
                /* Hide scrollbar for Chrome, Safari and Opera */
                '&::-webkit-scrollbar': {
                    display: 'none'
                },
        }}>
            <Box sx={{
                p: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: `1px solid ${theme.palette.divider}`
            }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <CategoryIcon fontSize="small" />
                    Catalogs
                </Typography>
            </Box>

            <List component="nav" sx={{ 
                p: 0, 
                flexGrow: 1, 
              
                /* Hide scrollbar for IE, Edge and Firefox */
                msOverflowStyle: 'none',
                scrollbarWidth: 'none'
            }}>
                {/* Option to clear selection / view all */}
                <ListItemButton
                    onClick={() => setSelectedCategory(null)}
                    sx={{
                        pl: 2,
                        py: 1,
                        backgroundColor: selectedCategoryId === null ? `${theme.palette.primary.main}1A` : 'transparent',
                        borderRight: selectedCategoryId === null ? `3px solid ${theme.palette.primary.main}` : 'none',
                    }}
                >
                    <ListItemText
                        primary="All Assets"
                        primaryTypographyProps={{
                            variant: "body2",
                            sx: {
                                fontWeight: selectedCategoryId === null ? 600 : 500,
                                color: selectedCategoryId === null ? theme.palette.primary.main : theme.palette.text.primary,
                            }
                        }}
                    />
                </ListItemButton>

                {categories.filter(cat => cat.isActive).map((cat) => (
                    <CategoryItem key={cat.categoryId} category={cat} level={0} />
                ))}
            </List>
        </Box>
    );
};
