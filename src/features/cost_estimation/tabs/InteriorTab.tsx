import React, { useMemo } from 'react';
import { Box, LinearProgress } from '@mui/material';
import Label from '../../../components/CommonLabel';
import SubLabel from '../../../components/CommonSubLabel';
import SubTitle from '../../../components/CommonSubTitle';
import StarIcon from '@mui/icons-material/Star';
import CostLayout from '../CostLayout';
import CommonGalleryCard from '../../../components/CommonGalleryCard';
// import materialIndoorIcon removed as file is missing from assets
const materialIndoorIcon = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='%23f1f5f9'/><text x='50%' y='50%' font-family='sans-serif' font-size='10' fill='%2394a3b8' text-anchor='middle' dy='.3em'>No Image</text></svg>";
import { isPointInPolygon } from '../FullCostEditUtils';
import CommonSelect from '../../../components/CommonSelect';

interface InteriorTabProps {
  selectedObject: string;
  setSelectedObject: (id: string) => void;
  objectTypes: any[];
  setSelectedMaterial: (id: string | null) => void;
  selectedMaterial: string | null;
  itemsInSelectedArea: any[];
  selectedRoomName: string;
  floorPlanData: any;
  itemsGroupedByRoom: any[];
  itemsWithCosts: any[];
  allRoomsWithCosts: any[];
  maxValue: number;
  thumbnailBlobUrls?: Record<string, string>;
  EstimatedData?: any;
}

const InteriorTab: React.FC<InteriorTabProps> = ({
  selectedObject,
  setSelectedObject,
  objectTypes,
  setSelectedMaterial,
  selectedMaterial,
  itemsInSelectedArea,
  selectedRoomName,
  floorPlanData,
  itemsGroupedByRoom,
  itemsWithCosts,
  allRoomsWithCosts,
  maxValue,
  thumbnailBlobUrls = {},
}) => {
  // ── 1. Room Selection Logic (Calculations handled in useCostValues) ──
  const roomTotal = useMemo(() => {
    return selectedObject === 'all'
      ? itemsGroupedByRoom.reduce((t: number, r: any) => t + r.items.reduce((s: number, i: any) => s + (i.cost || 0), 0), 0)
      : itemsWithCosts.reduce((s: number, i: any) => s + (i.cost || 0), 0);
  }, [selectedObject, itemsGroupedByRoom, itemsWithCosts]);

  const budgetPercentage = maxValue > 0 ? (roomTotal / maxValue) * 100 : 0;
  const isExceeded = budgetPercentage > 100;

  // ── 4. Right Side: Price Summary & Budget ──
  const priceSummaryRows = useMemo(() => {
    if (allRoomsWithCosts.length === 0) return [];
    const rows = allRoomsWithCosts.map((room: any) => ({
      label: room.name,
      value: `₹${Math.round(room.totalCost).toLocaleString('en-IN')}`,
    }));
    rows.push({
      label: 'Total',
      value: `₹${Math.round(allRoomsWithCosts.reduce((s: number, r: any) => s + (r.totalCost || 0), 0)).toLocaleString('en-IN')}`,
      highlightValue: true,
      boldLabel: true,
      dividerBefore: true,
    } as any);
    return rows;
  }, [allRoomsWithCosts]);

  // ── Coordinate-based Room Matching Utility ──
  const getItemRoomName = (item: any) => {
    if (selectedObject !== 'all' || !floorPlanData || item.x === undefined) return selectedRoomName;
    try {
      const layers = Object.values(floorPlanData?.layers || {});
      for (const layer of layers) {
        const l = layer as any;
        if (l.id !== item.layerId) continue;
        if (!l?.areas || !l?.vertices) continue;
        
        for (const [, area] of Object.entries(l.areas)) {
          const areaData = area as any;
          const areaVertices = (areaData.vertices || []).map((vId: string) => l.vertices[vId]).filter((v: any) => v).map((v: any) => ({ x: v.x, y: v.y }));
          if (areaVertices.length >= 3 && isPointInPolygon({ x: item.x, y: item.y }, areaVertices)) {
            const roomObj = objectTypes.find((obj: any) => obj.id === areaData.id);
            return roomObj?.displayName || areaData.displayName || areaData.name || "Unnamed Room";
          }
        }
      }
    } catch (e) { console.error(e); }
    return "Outdoor";
  };

  // ── 3. Center UI: Product Detail & Grouped Price ──
  const renderProductDetail = () => {
    if (itemsInSelectedArea.length === 0) {
      return (
        <CostLayout title="Product Detail" sections={[]} sharp sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(100vh - 350px)', bgcolor: '#f8fafc', borderRadius: '12px', border: '1px dashed #e2e8f0' }}>
          <Box sx={{ textAlign: 'center', p: 4 }}>
            <SubTitle subtitle="Product Detail" sx={{ mb: 2, fontWeight: 800, color: '#94a3b8' }} />
            <SubLabel sublabel="No furniture items found in this room. Add assets from the editor to see cost details here." sx={{ color: '#94a3b8', maxWidth: 280, display: 'block', mx: 'auto' }} />
          </Box>
        </CostLayout>
      );
    }

    const selectedItem = selectedMaterial ? itemsWithCosts.find((item: any) => item.id === selectedMaterial) : itemsWithCosts[0];
    if (!selectedItem) return null;

    const itemCost = selectedItem.cost || 0;
    const asset3DName = selectedItem.name;
    const thumbnailUrl = thumbnailBlobUrls[selectedItem.id] || selectedItem.thumbnailUrl || null;

    return (
      <CostLayout title="Product Detail" sections={[]} sharp sx={{ position: 'sticky', top: 0, height: 'max-content', maxHeight: 'calc(100vh - 200px)', overflowY: 'auto' }}>
        {/* Centered Detail Card */}
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', pb: 4, mb: 2, borderBottom: '1px solid #f1f5f9' }}>
          <Box sx={{ width: '100%', mb: 3, display: 'flex', justifyContent: 'center' }}>
            <CommonGalleryCard title="" time="" imageUrl={thumbnailUrl || materialIndoorIcon} isMoreIcon={false} sx={{ width: '280px', height: '220px', borderRadius: 4, border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 10px 30px -10px rgba(0,0,0,0.1)' }} />
          </Box>
          <Box sx={{ width: '100%' }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, mb: 2 }}>
              <SubTitle subtitle={asset3DName} sx={{ fontWeight: 900, color: '#0f172a', fontSize: '1.4rem', letterSpacing: '-0.5px' }} />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: '#f8fafc', px: 2, py: 0.5, borderRadius: 100 }}>
                {[...Array(5)].map((_, i) => <StarIcon key={i} sx={{ fontSize: 14, color: '#fbbf24' }} />)}
                <SubLabel sublabel="Verified Asset" sx={{ color: '#64748b', fontWeight: 700, ml: 1, fontSize: '11px' }} />
              </Box>
            </Box>
            {itemCost > 0 && (
              <Box sx={{ display: 'inline-block', bgcolor: '#e2f2f1', px: 3, py: 1, borderRadius: 2 }}>
                <Label label={`₹${itemCost.toLocaleString('en-IN')}`} sx={{ fontSize: '1.6rem', fontWeight: 900, color: '#29B0A1' }} />
              </Box>
            )}
          </Box>
        </Box>

        {/* 3. Aggregation Logic: Grouped Price Summary */}
        <SubTitle subtitle="Price Summary" sx={{ mb: 2, fontWeight: 800, color: '#1a1a1a' }} />
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          {(selectedObject === 'all' ? itemsGroupedByRoom : [{ roomName: selectedRoomName, items: itemsWithCosts }]).map((group: any, idx: number) => {
            const grouped: any = {};
            group.items.forEach((it: any) => {
              const name = it.asset3DName || it.name;
              if (!grouped[name]) grouped[name] = { name, qty: 0, total: 0 };
              grouped[name].qty++;
              grouped[name].total += it.cost || 0;
            });
            if (Object.keys(grouped).length === 0) return null;
            return (
              <Box key={idx}>
                <Label label={group.roomName} sx={{ fontWeight: 800, color: '#29B0A1', borderBottom: '1px solid #29B0A1', pb: 0.5, display: 'inline-block', mb: 1.5 }} />
                {Object.values(grouped).map((it: any, i: number) => (
                  <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.8 }}>
                    <SubLabel sublabel={it.name} sx={{ color: 'text.secondary', fontWeight: 500 }} />
                    <Box sx={{ display: 'flex', gap: 4 }}>
                      <SubLabel sublabel={`x${it.qty}`} sx={{ color: 'text.secondary', fontWeight: 600 }} />
                      <Label label={`₹${it.total.toLocaleString('en-IN')}`} sx={{ fontWeight: 700, minWidth: 80, textAlign: 'right' }} />
                    </Box>
                  </Box>
                ))}
              </Box>
            );
          })}
        </Box>
      </CostLayout>
    );
  };

  return (
    <Box sx={{ width: '100%', p: 1, display: 'flex', gap: 2 }}>
      {/* ── 1. Room Selection Logic (Left Panel) ── */}
      <Box sx={{ width: '30%', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <CommonSelect
          label="Select Room"
          value={selectedObject}
          onChange={(e: any) => setSelectedObject(e.target.value)}
          options={objectTypes.map(t => ({ value: t.id, label: t.displayName || t.name, key: t.id }))}
          MenuProps={{
            PaperProps: {
              sx: {
                maxHeight: 300,
                mt: 1,
                boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
                borderRadius: '12px',
                '& .MuiMenuItem-root': {
                  color: '#0f172a',
                  fontWeight: 600,
                  fontSize: '14px',
                  py: 1.5,
                  '&:hover': { bgcolor: '#f1f5f9' },
                  '&.Mui-selected': { bgcolor: '#e2f2f1', color: '#29B0A1', '&:hover': { bgcolor: '#e2f2f1' } }
                }
              }
            }
          }}
          sx={{
            '& .MuiOutlinedInput-root': {
              borderRadius: '12px',
              bgcolor: '#fff',
              '& fieldset': { borderColor: '#e2e8f0', borderWidth: '1px' },
              '&:hover fieldset': { borderColor: '#29B0A1' },
              '&.Mui-focused fieldset': { borderColor: '#29B0A1', borderWidth: '2px' },
            },
            '& .MuiSelect-select': {
              fontSize: '14px',
              fontWeight: 700,
              color: '#0f172a',
              py: '12px !important'
            }
          }}
        />

        <CostLayout
          title="List of Assets"
          sections={[]}
          sharp
          sx={{ flexGrow: 1, maxHeight: 'calc(100vh - 240px)', overflowY: 'auto', backgroundColor: '#fafafa' }}
        >
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5 }}>
            {itemsWithCosts.map((item: any) => (
              <CommonGalleryCard
                key={item.id}
                title={item.name || 'Item'}
                isTitleShown={true}
                imageUrl={thumbnailBlobUrls[item.id] || item.thumbnailUrl || materialIndoorIcon}
                time={getItemRoomName(item)}
                isMoreIcon={false}
                onClick={() => setSelectedMaterial(item.id)}
                sx={{
                  cursor: 'pointer',
                  width: '100%',
                  maxWidth: 'none',
                  border: selectedMaterial === item.id ? '2px solid #26a69a' : '1px solid #eef2f6',
                  transform: selectedMaterial === item.id ? 'translateY(-4px)' : 'none',
                  boxShadow: selectedMaterial === item.id ? '0 10px 15px -3px rgba(38, 166, 154, 0.2)' : 'none',
                }}
              />
            ))}
            {itemsWithCosts.length === 0 && (
              <Box sx={{ gridColumn: '1 / -1', textAlign: 'center', py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                <SubLabel sublabel="Empty Inventory" sx={{ color: '#94a3b8', fontWeight: 700, fontSize: '0.9rem' }} />
                <SubLabel sublabel="Select another room or add items" sx={{ color: '#cbd5e1', fontSize: '0.75rem' }} />
              </Box>
            )}
          </Box>
        </CostLayout>
      </Box>

      {/* ── Center UI: Product Detail & Grouped Price ── */}
      <Box sx={{ width: '40%', p: 1 }}>
        {renderProductDetail()}
      </Box>

      {/* ── 4. Right Side: Price Summary & Budget ── */}
      <Box sx={{ width: '30%', p: 1 }}>
        <CostLayout title="Project Budget" sections={[]} sharp sx={{ mb: 1 }}>
          <SubLabel sublabel={`${budgetPercentage.toFixed(0)}% Used`} sx={{ mb: 1, color: isExceeded ? '#e53935' : 'text.secondary', display: 'block' }} />
          <LinearProgress
            variant="determinate"
            value={Math.min(budgetPercentage, 100)}
            sx={{
              height: 4, borderRadius: 0,
              backgroundColor: '#eef2f6',
              '& .MuiLinearProgress-bar': { backgroundColor: isExceeded ? '#e53935' : '#29B0A1' }
            }}
          />
        </CostLayout>

        <CostLayout title="Price Summary" sections={priceSummaryRows.length > 0 ? [{ rows: priceSummaryRows }] : []} sharp>
          {priceSummaryRows.length === 0 && <SubLabel sublabel="No costs found" sx={{ color: 'text.secondary' }} />}
        </CostLayout>
      </Box>
    </Box>
  );
};

export default InteriorTab;
