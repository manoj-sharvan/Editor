import React from 'react';
import {
    Box, Divider, Paper,
    RadioGroup, FormControlLabel, Radio, Typography
} from '@mui/material';
import CommonAccordion from '../../../components/CommonAccordion';
import CommonTable from '../../../components/CommonTable';
import CommonButton from '../../../components/CommonButton';
import CommonSelect from '../../../components/CommonSelect';
import CommonTextField from '../../../components/CommonTextField';
import CommonNumberField from '../../../components/CommonNumberField';

// ── Showcase: Summary & Estimation Components ──────────────────────────────
import SubTitle from '../../../components/CommonSubTitle';       // subtitle1 · primary · fw600
import Label from '../../../components/CommonLabel';             // body2   · primary · fw600
import SubLabel from '../../../components/CommonSubLabel';       // caption · secondary · fw600
import Description from '../../../components/CommonDescription'; // body1   · secondary · fw400

interface CostSummaryTabProps {
    materials: any;
    setMaterials: any;
    rccMaterials: any;
    structureDetails: any;
    labour: any;
    setLabour: any;
    finishes: any;
    plumbing: any;
    electrical: any;
    openings: any;
    carpentry: any;
    onInputChange: any;
    handleRecalculate: any;
    totals: any;
    formatCurrency: any;
    dynamicCostBusinessLoading: boolean;
    modifiedSections: Set<string>;
    EstimatedData: any;
    setHasEdited: (val: boolean) => void;
    handleResetSection: (section: string) => void;
    subStructure: any;
    additionalCosts: any;
    discount: any;
    setDiscount: any;
}

const CostSummaryTab: React.FC<CostSummaryTabProps> = ({
    materials, rccMaterials, structureDetails, labour, finishes, plumbing, electrical,
    onInputChange, handleRecalculate, totals, formatCurrency, dynamicCostBusinessLoading, modifiedSections,
    handleResetSection, discount, setHasEdited, subStructure, additionalCosts
}) => {

    const handleReset = (section: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (handleResetSection) handleResetSection(section);
    };

    const hideScrollbar = {
        msOverflowStyle: 'none',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
    };

    return (
        <Box sx={{ 
            display: 'flex', 
            gap: 3, 
            p: 3, 
            height: 'calc(100vh - 180px)', 
            overflow: 'hidden' 
        }}>
            {/* A. Cost Inputs (Accordion Style) - Left Column */}
            <Box sx={{ 
                width: { xs: '100%', md: '42%' }, 
                height: '100%', 
                overflowY: 'auto',
                ...hideScrollbar,
                pr: 1 
            }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3, pt: 1 }}>
                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: '#29B0A1' }} />
                    <SubTitle subtitle="Cost Inputs" sx={{ mb: 0, color: '#29B0A1', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '1px' }} />
                </Box>


                {/* 1. Material Costs */}
                <CommonAccordion
                    title="MATERIAL COSTS"
                    secondaryText={modifiedSections.has('materials') ? "MODIFIED" : ""}
                    showDot
                    dotColor={modifiedSections.has('materials') ? '#29B0A1' : '#ccc'}
                    sx={{ mb: 2 }}
                >
                    <Box sx={{ p: 2 }}>
                        {/* Brick Section */}
                        <Box sx={{ mb: 2.5 }}>
                            <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
                                <SubLabel sublabel="Brick Construction" sx={{ fontSize: '10px', textTransform: 'uppercase', color: '#666', fontWeight: 800 }} />
                            </Box>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mb: 1 }}>
                                <Box sx={{ gridColumn: 'span 2' }}>
                                    <CommonSelect
                                        fullWidth
                                        size="small"
                                        label="Brick Type"
                                        value={materials.brick.type}
                                        onChange={(e: any) => onInputChange('materials', 'brick', 'type', e.target.value)}
                                        options={[
                                            { key: 'red_bricks', value: 'red_bricks', label: 'Red Bricks' },
                                            { key: 'flyash_bricks', value: 'flyash_bricks', label: 'Fly Ash Bricks' },
                                            { key: 'aac_blocks', value: 'aac_blocks', label: 'AAC Blocks' }
                                        ]}
                                        sx={{ '& .MuiOutlinedInput-root': { height: '36px' } }}
                                    />
                                </Box>
                                <CommonNumberField fullWidth label="Qty (No)" value={materials.brick.qty} onChange={(e: any) => onInputChange('materials', 'brick', 'qty', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField fullWidth label="Rate (₹/No)" withIcon="₹" value={Math.round(materials.brick.rate || 0)} onChange={(e: any) => onInputChange('materials', 'brick', 'rate', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                            </Box>
                        </Box>

                        {/* Sand Section */}
                        <Box sx={{ mb: 2.5 }}>
                            <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
                                <SubLabel sublabel="Sand (m³)" sx={{ fontSize: '10px', textTransform: 'uppercase', color: '#666', fontWeight: 800 }} />
                            </Box>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                                <CommonNumberField fullWidth label="Volume" value={materials.sand.vol} onChange={(e) => onInputChange('materials', 'sand', 'vol', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField fullWidth label="Rate" withIcon="₹" value={Math.round(materials.sand.rate || 0)} onChange={(e) => onInputChange('materials', 'sand', 'rate', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                            </Box>
                        </Box>

                        {/* Cement Section */}
                        <Box sx={{ mb: 1 }}>
                            <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
                                <SubLabel sublabel="Cement (Bags)" sx={{ fontSize: '10px', textTransform: 'uppercase', color: '#666', fontWeight: 800 }} />
                            </Box>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                                <CommonNumberField fullWidth label="Bags" value={materials.cement.bags} onChange={(e) => onInputChange('materials', 'cement', 'bags', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField fullWidth label="Rate" withIcon="₹" value={Math.round(materials.cement.rate || 0)} onChange={(e) => onInputChange('materials', 'cement', 'rate', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                            </Box>
                        </Box>
                        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                            <CommonButton name="Reset Section" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('materials', e)} disabled={!modifiedSections.has('materials')} />
                        </Box>
                    </Box>
                </CommonAccordion>

                {/* 2. RCC Materials */}
                <CommonAccordion
                    title="RCC MATERIALS"
                    secondaryText={modifiedSections.has('rcc') ? "MODIFIED" : ""}
                    showDot
                    dotColor={modifiedSections.has('rcc') ? '#29B0A1' : '#ccc'}
                    sx={{ mb: 2 }}
                    defaultExpanded={false}
                >
                    <Box sx={{ p: 2 }}>
                        <Box sx={{ mb: 2 }}>
                            <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
                                <SubLabel sublabel="Steel (kg)" sx={{ fontSize: '10px', textTransform: 'uppercase', color: '#666' }} />
                            </Box>
                            <Box display="flex" gap={1}>
                                <CommonNumberField fullWidth label="Qty" value={rccMaterials.steel.qty} onChange={(e) => onInputChange('rcc', 'steel', 'qty', e.target.value)} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField fullWidth label="Rate" withIcon="₹" value={Math.round(rccMaterials.steel.rate || 0)} onChange={(e) => onInputChange('rcc', 'steel', 'rate', e.target.value)} size="small" margin="none" sx={{ m: 0 }} />
                            </Box>
                        </Box>
                        <Box sx={{ mb: 2 }}>
                            <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
                                <SubLabel sublabel="Cement (Bags)" sx={{ fontSize: '10px', textTransform: 'uppercase', color: '#666' }} />
                            </Box>
                            <Box display="flex" gap={1}>
                                <CommonNumberField fullWidth label="Qty" value={rccMaterials.cement.bags} onChange={(e) => onInputChange('rcc', 'cement', 'bags', e.target.value)} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField fullWidth label="Rate" withIcon="₹" value={Math.round(rccMaterials.cement.rate || 0)} onChange={(e) => onInputChange('rcc', 'cement', 'rate', e.target.value)} size="small" margin="none" sx={{ m: 0 }} />
                            </Box>
                        </Box>
                        <Box sx={{ mb: 2 }}>
                            <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
                                <SubLabel sublabel="Concrete (m³)" sx={{ fontSize: '10px', textTransform: 'uppercase', color: '#666' }} />
                            </Box>
                            <Box display="flex" gap={1}>
                                <CommonNumberField fullWidth label="Volume" value={rccMaterials.concrete.vol} onChange={(e) => onInputChange('rcc', 'concrete', 'vol', e.target.value)} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField fullWidth label="Rate" withIcon="₹" value={Math.round(rccMaterials.concrete.rate || 0)} onChange={(e) => onInputChange('rcc', 'concrete', 'rate', e.target.value)} size="small" margin="none" sx={{ m: 0 }} />
                            </Box>
                        </Box>
                        <Box sx={{ mt: 2, p: 2, bgcolor: '#fafafa', borderRadius: 2, border: '1px solid #e0e0e0' }}>
                            <SubTitle subtitle="Structural Details" sx={{ mb: 1.5, fontSize: '10px', textTransform: 'uppercase', fontWeight: 700 }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5 }}>
                                <Box sx={{ gridColumn: 'span 2' }}>
                                    <CommonSelect
                                        size="small"
                                        fullWidth
                                        value={structureDetails.foundation.type}
                                        onChange={(e) => onInputChange('structure', 'foundation', 'type', (e.target as HTMLInputElement).value)}
                                        options={[
                                            { key: 'Isolated', value: 'Isolated', label: 'Isolated' },
                                            { key: 'Combined Footing', value: 'Combined Footing', label: 'Combined Footing' },
                                            { key: 'Raft Foundation', value: 'Raft Foundation', label: 'Raft Foundation' }
                                        ]}
                                        sx={{ bgcolor: 'white' }}
                                    />
                                </Box>
                                <CommonNumberField label="Fdn Depth" value={structureDetails.foundation.depth} onChange={(e) => onInputChange('structure', 'foundation', 'depth', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField label="Col Count" value={structureDetails.columns.count} onChange={(e) => onInputChange('structure', 'columns', 'count', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonTextField label="Col Size (mm)" value={structureDetails.columns.size} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onInputChange('structure', 'columns', 'size', e.target.value)} size="small" sx={{ mt: 0 }} />
                                <CommonNumberField label="Slab Thick" value={structureDetails.slab.thickness} onChange={(e) => onInputChange('structure', 'slab', 'thickness', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField label="Beam Count" value={structureDetails.beams.count} onChange={(e) => onInputChange('structure', 'beams', 'count', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonTextField label="Beam Size (mm)" value={structureDetails.beams.size} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onInputChange('structure', 'beams', 'size', e.target.value)} size="small" sx={{ mt: 0 }} />
                            </Box>
                        </Box>
                        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                            <CommonButton name="Reset Section" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('rcc', e)} disabled={!modifiedSections.has('rcc')} />
                        </Box>
                    </Box>
                </CommonAccordion>

                {/* 3. Labour Costs */}
                <CommonAccordion
                    title="LABOUR COSTS"
                    secondaryText={modifiedSections.has('labour') ? "MODIFIED" : ""}
                    showDot
                    dotColor={modifiedSections.has('labour') ? '#29B0A1' : '#ccc'}
                    sx={{ mb: 2 }}
                    defaultExpanded={false}
                >
                    <Box sx={{ p: 2 }}>
                        <RadioGroup row value={labour.calculationType || 'sqft'} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onInputChange('labour', 'calculationType', null, e.target.value)} sx={{ mb: 1, gap: 2 }}>
                            <FormControlLabel value="sqft" control={<Radio size="small" color="primary" />} label={<SubLabel sublabel="Charge Per Sqft" sx={{ fontWeight: 700, fontSize: '10px' }} />} />
                            <FormControlLabel value="standard" control={<Radio size="small" color="primary" />} label={<SubLabel sublabel="Standard Rates" sx={{ fontWeight: 700, fontSize: '10px' }} />} />
                        </RadioGroup>
                        {(labour.calculationType || 'standard') === 'standard' ? (
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1 }}>
                                <CommonNumberField label="Skilled Rate" withIcon="₹" value={Math.round(labour.skilled || 0)} onChange={(e) => onInputChange('labour', 'skilled', null, parseFloat(e.target.value))} />
                                <CommonNumberField label="Unskilled Rate" withIcon="₹" value={Math.round(labour.unskilled || 0)} onChange={(e) => onInputChange('labour', 'unskilled', null, parseFloat(e.target.value))} />
                            </Box>
                        ) : (
                            <CommonNumberField label="Labour Rate per Sqft (₹)" withIcon="₹" fullWidth value={Math.round(labour.ratePerSqft || 0)} onChange={(e) => onInputChange('labour', 'ratePerSqft', null, parseFloat(e.target.value))} />
                        )}
                        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                            <CommonButton name="Reset Section" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('labour', e)} disabled={!modifiedSections.has('labour')} />
                        </Box>
                    </Box>
                </CommonAccordion>

                {/* 3.1 Sub-Structure */}
                <CommonAccordion
                    title="SUB-STRUCTURE CONSTRUCTION"
                    secondaryText={modifiedSections.has('subStructure') ? "MODIFIED" : ""}
                    showDot
                    dotColor={modifiedSections.has('subStructure') ? '#29B0A1' : '#ccc'}
                    sx={{ mb: 2 }}
                    defaultExpanded={false}
                >
                    <Box sx={{ p: 2 }}>
                        <Box sx={{ mb: 2 }}>
                            <Label label="Excavation & PCC" sx={{ display: 'block', mb: 1.5, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mb: 2 }}>
                                <CommonNumberField fullWidth label="Excavation (m³)" value={subStructure.items?.find((i: any) => i.name === 'Excavation')?.quantity?.split(' ')[0] || 0} onChange={(e) => {
                                    const items = [...subStructure.items];
                                    const idx = items.findIndex(i => i.name === 'Excavation');
                                    if (idx !== -1) items[idx] = { ...items[idx], quantity: `${e.target.value} m³` };
                                    onInputChange('subStructure', null, 'items', items);
                                }} />
                                <CommonNumberField fullWidth label="Exc. Rate" withIcon="₹" value={subStructure.items?.find((i: any) => i.name === 'Excavation')?.cost || 0} onChange={(e) => {
                                    const items = [...subStructure.items];
                                    const idx = items.findIndex(i => i.name === 'Excavation');
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('subStructure', null, 'items', items);
                                }} />
                            </Box>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                                <CommonNumberField fullWidth label="PCC Volume (m³)" value={subStructure.items?.find((i: any) => i.name === 'PCC Base' || i.name === 'PCC')?.quantity?.split(' ')[0] || 0} onChange={(e) => {
                                    const items = [...subStructure.items];
                                    const idx = items.findIndex(i => i.name === 'PCC Base' || i.name === 'PCC');
                                    if (idx !== -1) items[idx] = { ...items[idx], quantity: `${e.target.value} m³` };
                                    onInputChange('subStructure', null, 'items', items);
                                }} />
                                <CommonNumberField fullWidth label="PCC Rate" withIcon="₹" value={subStructure.items?.find((i: any) => i.name === 'PCC Base' || i.name === 'PCC')?.cost || 0} onChange={(e) => {
                                    const items = [...subStructure.items];
                                    const idx = items.findIndex(i => i.name === 'PCC Base' || i.name === 'PCC');
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('subStructure', null, 'items', items);
                                }} />
                            </Box>
                        </Box>
                        <Box sx={{ mb: 1 }}>
                            <Label label="Soling & Filling" sx={{ display: 'block', mb: 1.5, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                                <CommonNumberField fullWidth label="Soling Cost" withIcon="₹" value={subStructure.items?.find((i: any) => i.name === 'Soling')?.cost || 0} onChange={(e) => {
                                    const items = [...subStructure.items];
                                    const idx = items.findIndex(i => i.name === 'Soling');
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('subStructure', null, 'items', items);
                                }} />
                                <CommonNumberField fullWidth label="Plinth Fill" withIcon="₹" value={subStructure.items?.find((i: any) => i.name === 'Plinth Filling')?.cost || 0} onChange={(e) => {
                                    const items = [...subStructure.items];
                                    const idx = items.findIndex(i => i.name === 'Plinth Filling');
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('subStructure', null, 'items', items);
                                }} />
                            </Box>
                        </Box>
                        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                            <CommonButton name="Reset Section" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('subStructure', e)} disabled={!modifiedSections.has('subStructure')} />
                        </Box>
                    </Box>
                </CommonAccordion>

                {/* 3.2 External Works */}
                <CommonAccordion
                    title="EXTERNAL WORKS"
                    secondaryText={modifiedSections.has('additionalCosts') ? "MODIFIED" : ""}
                    showDot
                    dotColor={modifiedSections.has('additionalCosts') ? '#29B0A1' : '#ccc'}
                    sx={{ mb: 2 }}
                    defaultExpanded={false}
                >
                    <Box sx={{ p: 2 }}>
                        <Box sx={{ mb: 2.5 }}>
                            <Label label="Tanks & Drainage" sx={{ display: 'block', mb: 1.5, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mb: 1.5 }}>
                                <CommonNumberField fullWidth label="Overhead Tank" withIcon="₹" value={additionalCosts.items?.find((i: any) => i.name.includes('Overhead'))?.cost || 0} onChange={(e) => {
                                    const items = [...additionalCosts.items];
                                    const idx = items.findIndex(i => i.name.includes('Overhead'));
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('additionalCosts', null, 'items', items);
                                }} />
                                <CommonNumberField fullWidth label="Septic & Drain" withIcon="₹" value={additionalCosts.items?.find((i: any) => i.name.includes('Septic'))?.cost || 0} onChange={(e) => {
                                    const items = [...additionalCosts.items];
                                    const idx = items.findIndex(i => i.name.includes('Septic'));
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('additionalCosts', null, 'items', items);
                                }} />
                            </Box>
                        </Box>
                        <Box sx={{ mb: 1 }}>
                            <Label label="Other External" sx={{ display: 'block', mb: 1.5, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                                <CommonNumberField fullWidth label="Staircase Cost" withIcon="₹" value={additionalCosts.items?.find((i: any) => i.name.includes('Staircase'))?.cost || 0} onChange={(e) => {
                                    const items = [...additionalCosts.items];
                                    const idx = items.findIndex(i => i.name.includes('Staircase'));
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('additionalCosts', null, 'items', items);
                                }} />
                                <CommonNumberField fullWidth label="Compound Wall" withIcon="₹" value={additionalCosts.items?.find((i: any) => i.name.includes('Compound'))?.cost || 0} onChange={(e) => {
                                    const items = [...additionalCosts.items];
                                    const idx = items.findIndex(i => i.name.includes('Compound'));
                                    if (idx !== -1) items[idx] = { ...items[idx], cost: parseFloat(e.target.value) };
                                    onInputChange('additionalCosts', null, 'items', items);
                                }} />
                            </Box>
                        </Box>
                        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                            <CommonButton name="Reset Section" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('additionalCosts', e)} disabled={!modifiedSections.has('additionalCosts')} />
                        </Box>
                    </Box>
                </CommonAccordion>

                {/* 4. Tiles & Painting */}
                <CommonAccordion
                    title="TILES & PAINTING"
                    secondaryText={modifiedSections.has('finishes') ? "MODIFIED" : ""}
                    showDot
                    dotColor={modifiedSections.has('finishes') ? '#29B0A1' : '#ccc'}
                    sx={{ mb: 2 }}
                    defaultExpanded={false}
                >
                    <Box sx={{ p: 2 }}>
                        <Box sx={{ mb: 2 }}>
                            {/* Label for field group */}
                            <Label label="Tiles" sx={{ display: 'block', mb: 1, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />

                            <SubLabel sublabel="Floor Tiles" sx={{ fontSize: '10px', mb: 0.5, display: 'block', fontWeight: 700 }} />
                            <Box display="flex" gap={1} sx={{ mb: 1.5 }}>
                                <CommonNumberField fullWidth label="Qty (Nos)" value={finishes.tiles.floorQty} onChange={(e) => onInputChange('finishes', 'tiles', 'floorQty', parseFloat(e.target.value))} />
                                <CommonNumberField fullWidth label="Rate (₹/Nos)" withIcon="₹" value={finishes.tiles.floorRate} onChange={(e) => onInputChange('finishes', 'tiles', 'floorRate', parseFloat(e.target.value))} />
                            </Box>

                            <SubLabel sublabel="Wall Tiles" sx={{ fontSize: '10px', mb: 0.5, display: 'block', fontWeight: 700 }} />
                            <Box display="flex" gap={1}>
                                <CommonNumberField fullWidth label="Qty (Nos)" value={finishes.tiles.wallQty} onChange={(e) => onInputChange('finishes', 'tiles', 'wallQty', parseFloat(e.target.value))} />
                                <CommonNumberField fullWidth label="Rate (₹/Nos)" withIcon="₹" value={finishes.tiles.wallRate} onChange={(e) => onInputChange('finishes', 'tiles', 'wallRate', parseFloat(e.target.value))} />
                            </Box>
                        </Box>
                        <Box sx={{ mb: 2 }}>
                            <Label label="Painting" sx={{ display: 'block', mb: 1, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1, mb: 1 }}>
                                <CommonNumberField label="Coats" value={finishes.painting.coats} onChange={(e) => onInputChange('finishes', 'painting', 'coats', parseFloat(e.target.value))} />
                                <CommonNumberField label="Putty Rate" withIcon="₹" value={finishes.painting.puttyRate} onChange={(e) => onInputChange('finishes', 'painting', 'puttyRate', parseFloat(e.target.value))} />
                                <CommonNumberField label="Primer Rate" withIcon="₹" value={finishes.painting.primerRate} onChange={(e) => onInputChange('finishes', 'painting', 'primerRate', parseFloat(e.target.value))} />
                            </Box>
                            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                                <CommonNumberField label="Int. Paint Rate" withIcon="₹" value={finishes.painting.interiorPaintRate} onChange={(e) => onInputChange('finishes', 'painting', 'interiorPaintRate', parseFloat(e.target.value))} />
                                <CommonNumberField label="Ext. Paint Rate" withIcon="₹" value={finishes.painting.exteriorPaintRate} onChange={(e) => onInputChange('finishes', 'painting', 'exteriorPaintRate', parseFloat(e.target.value))} />
                            </Box>
                        </Box>
                        {/* Description for summary info line */}
                        <Box sx={{ bgcolor: '#f5f5f5', p: 1.5, borderRadius: 2, textAlign: 'center', border: '1px dashed #ccc' }}>
                            <Description
                                description={`Primer — ${finishes.painting.primerQty} L  ·  Paint — ${finishes.painting.paintQty} L`}
                                sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#29B0A1', m: 0 }}
                            />
                        </Box>
                        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
                            <CommonButton name="Reset Section" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('finishes', e)} disabled={!modifiedSections.has('finishes')} />
                        </Box>
                    </Box>
                </CommonAccordion>

                {/* 5. Mechanical (MEP) */}
                <CommonAccordion
                    title="MECHANICAL (MEP)"
                    secondaryText={modifiedSections.has('plumbing') || modifiedSections.has('electrical') ? "MODIFIED" : ""}
                    showDot
                    dotColor={modifiedSections.has('plumbing') || modifiedSections.has('electrical') ? '#29B0A1' : '#ccc'}
                    sx={{ mb: 2 }}
                    defaultExpanded={false}
                >
                    <Box sx={{ p: 2 }}>
                        <Box sx={{ mb: 2 }}>
                            <Label label="Plumbing" sx={{ display: 'block', mb: 1, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1, mb: 1 }}>
                                <CommonNumberField label="Cold Pipes (m)" value={plumbing.coldPipes} onChange={(e) => onInputChange('plumbing', null, 'coldPipes', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField label="Hot Pipes (m)" value={plumbing.hotPipes} onChange={(e) => onInputChange('plumbing', null, 'hotPipes', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                                <CommonNumberField label="Drainage Pipes (m)" value={plumbing.drainagePipes} onChange={(e) => onInputChange('plumbing', null, 'drainagePipes', parseFloat(e.target.value))} size="small" margin="none" sx={{ m: 0 }} />
                            </Box>
                            <SubLabel sublabel="Pipe Rates (₹/m)" sx={{ display: 'block', mb: 1, textTransform: 'uppercase' }} />
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1 }}>
                                <CommonNumberField label="Cold Rate" margin="none" sx={{ margin: 0 }} withIcon="₹" value={Math.round(plumbing.coldRate || 0)} onChange={(e) => onInputChange('plumbing', null, 'coldRate', parseFloat(e.target.value))} />
                                <CommonNumberField label="Hot Rate" margin="none" sx={{ margin: 0 }} withIcon="₹" value={Math.round(plumbing.hotRate || 0)} onChange={(e) => onInputChange('plumbing', null, 'hotRate', parseFloat(e.target.value))} />
                                <CommonNumberField label="DWV Rate" margin="none" sx={{ margin: 0 }} withIcon="₹" value={Math.round(plumbing.dwvRate || 0)} onChange={(e) => onInputChange('plumbing', null, 'dwvRate', parseFloat(e.target.value))} />
                                <CommonNumberField label="Tank System Total" margin="none" sx={{ margin: 0 }} withIcon="₹" value={Math.round(plumbing.tankTotal || 0)} onChange={(e) => onInputChange('plumbing', null, 'tankTotal', parseFloat(e.target.value))} />
                            </Box>
                        </Box>
                        <Divider sx={{ my: 2 }} />
                        <Box>
                            <Label label="Electrical" sx={{ display: 'block', mb: 1, fontSize: '11px', textTransform: 'uppercase', fontWeight: 800, color: '#444' }} />
                            {[
                                { label: 'Ceiling Lights', key: 'ceilingLights' },
                                { label: 'Fans', key: 'fans' },
                                { label: 'Tube Wall Lights', key: 'tubeWallLights' },
                                { label: 'Switchboards', key: 'switchboards' },
                                { label: 'Socket 5A', key: 'socket5A' },
                            ].map((item) => (
                                <Box key={item.key} sx={{ mb: 2 }}>
                                    <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.5}>
                                        <SubLabel sublabel={item.label} sx={{ fontSize: '10px', textTransform: 'uppercase', color: '#666', fontWeight: 700 }} />
                                    </Box>
                                    <Box sx={{ display: 'flex', gap: 1 }}>
                                        <CommonNumberField fullWidth size="small" margin="none" sx={{ margin: 0 }} label="Count" value={(electrical as any)[item.key].count} onChange={(e) => onInputChange('electrical', item.key, 'count', parseFloat(e.target.value))} />
                                        <CommonNumberField fullWidth size="small" margin="none" sx={{ margin: 0 }} label="Rate" withIcon="₹" value={Math.round((electrical as any)[item.key].rate || 0)} onChange={(e) => onInputChange('electrical', item.key, 'rate', parseFloat(e.target.value))} />
                                    </Box>
                                </Box>
                            ))}
                        </Box>
                        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
                            <CommonButton name="Reset Plumb" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('plumbing', e)} disabled={!modifiedSections.has('plumbing')} />
                            <CommonButton name="Reset Elec" size="small" variant="outlined" onClick={(e: React.MouseEvent) => handleReset('electrical', e)} disabled={!modifiedSections.has('electrical')} />
                        </Box>
                    </Box>
                </CommonAccordion>

            </Box>

            {/* B. Cost Breakdown Table - Right Column */}
            <Box sx={{ width: { xs: '100%', md: '58%' }, height: '100%' }}>
                <Paper elevation={0} sx={{ p: 0, borderRadius: 0, border: '1px solid', borderColor: 'divider', height: '100%', overflowY: 'auto', ...hideScrollbar }}>
                    <Box sx={{ p: 3, pb: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: '#29B0A1' }} />
                            {/* SubTitle for right-column heading */}
                            <SubTitle subtitle="Cost Breakdown" sx={{ mb: 0, color: '#29B0A1', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: '13px' }} />
                        </Box>
                        <CommonButton
                            name="Recalculate"
                            variant="contained"
                            onClick={handleRecalculate}
                            disabled={dynamicCostBusinessLoading}
                            loading={dynamicCostBusinessLoading}
                        />
                    </Box>
                    <Divider />

                    <Box sx={{
                        px: 2,
                        py: 2,
                        overflowY: 'visible',
                        msOverflowStyle: 'none',
                        scrollbarWidth: 'none'
                    }}>
                        <CommonTable
                            table_name="Cost Breakdown"
                            columns={[
                                {
                                    Field: 'name', DisplayName: 'Category', width: '70%', type: 'string',
                                    render: (row: any) => (
                                        <Box sx={{ 
                                            backgroundColor: row.isSubtotal ? '#f5f5f5' : row.isFurniture ? '#e8f5e9' : (row.isModified ? '#29B0A110' : 'transparent'),
                                            p: row.isSubtotal || row.isFurniture ? 1.5 : 0.5,
                                            borderRadius: '4px 0 0 4px',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            width: '100%',
                                            borderLeft: row.isModified ? '3px solid #29B0A1' : 'none'
                                        }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <Label 
                                                    label={row.name} 
                                                    sx={{ 
                                                        fontWeight: row.isSubtotal || row.isDiscount || row.isFurniture ? 800 : 700, 
                                                        color: row.isDiscount ? '#d32f2f' : row.isFurniture ? '#2e7d32' : 'text.primary',
                                                    } as any} 
                                                />
                                                {row.isModified && (
                                                    <Box sx={{ 
                                                        bgcolor: '#29B0A1', 
                                                        color: 'white', 
                                                        px: 0.8, 
                                                        py: 0.3, 
                                                        borderRadius: '12px', 
                                                        fontSize: '7px', 
                                                        fontWeight: 900,
                                                        letterSpacing: '0.5px',
                                                        boxShadow: '0 2px 4px rgba(41, 176, 161, 0.2)'
                                                    }}>
                                                        MODIFIED
                                                    </Box>
                                                )}
                                            </Box>
                                            {row.isDiscount && (
                                                <RadioGroup
                                                    row
                                                    value={discount.type || 'flat'}
                                                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                                        setHasEdited(true);
                                                        onInputChange('discount', 'type', null, e.target.value);
                                                    }}
                                                    sx={{ ml: 2 }}
                                                >
                                                    <Box sx={{ display: 'flex', bgcolor: '#f0f0f0', borderRadius: '4px', p: 0.2 }}>
                                                        <FormControlLabel 
                                                            value="flat" 
                                                            control={<Radio size="small" sx={{ display: 'none' }} />} 
                                                            label={
                                                                <Box sx={{ 
                                                                    px: 1, py: 0.2, borderRadius: '3px',
                                                                    bgcolor: discount.type === 'flat' ? '#29B0A1' : 'transparent',
                                                                    color: discount.type === 'flat' ? 'white' : '#666',
                                                                    cursor: 'pointer', fontWeight: 800, fontSize: '10px'
                                                                }}>₹</Box>
                                                            } 
                                                            sx={{ m: 0 }}
                                                        />
                                                        <FormControlLabel 
                                                            value="percent" 
                                                            control={<Radio size="small" sx={{ display: 'none' }} />} 
                                                            label={
                                                                <Box sx={{ 
                                                                    px: 1, py: 0.2, borderRadius: '3px',
                                                                    bgcolor: discount.type === 'percent' ? '#29B0A1' : 'transparent',
                                                                    color: discount.type === 'percent' ? 'white' : '#666',
                                                                    cursor: 'pointer', fontWeight: 800, fontSize: '10px'
                                                                }}>%</Box>
                                                            } 
                                                            sx={{ m: 0 }}
                                                        />
                                                    </Box>
                                                </RadioGroup>
                                            )}
                                        </Box>
                                    )
                                },
                                {
                                    Field: 'formattedCost', DisplayName: 'Cost', align: 'right', width: '30%', type: 'string',
                                    render: (row: any) => (
                                        <Box sx={{ 
                                            backgroundColor: row.isSubtotal ? '#f5f5f5' : row.isFurniture ? '#e8f5e9' : (row.isModified ? '#29B0A110' : 'transparent'),
                                            p: row.isSubtotal || row.isFurniture ? 1.5 : 0.5,
                                            borderRadius: '0 4px 4px 0',
                                            display: 'flex',
                                            justifyContent: 'flex-end',
                                            alignItems: 'center',
                                            width: '100%',
                                            minHeight: '40px'
                                        }}>
                                            {row.isDiscount ? (
                                                <CommonNumberField
                                                    value={discount.value || 0}
                                                    onChange={(e) => {
                                                        setHasEdited(true);
                                                        onInputChange('discount', 'value', null, e.target.value);
                                                    }}
                                                    size="small"
                                                    sx={{ 
                                                        width: '100px', 
                                                        '& .MuiInputBase-input': { 
                                                            textAlign: 'center', 
                                                            fontWeight: 800, 
                                                            color: '#666',
                                                            fontSize: '12px',
                                                            py: 0.5
                                                        },
                                                        '& .MuiOutlinedInput-root': {
                                                            height: '28px',
                                                            bgcolor: '#fff',
                                                            '& fieldset': { borderColor: '#ddd' }
                                                        }
                                                    }}
                                                />
                                            ) : (
                                                <Label 
                                                    label={row.formattedCost} 
                                                    sx={{ 
                                                        fontWeight: 800, 
                                                        color: row.isFurniture ? '#2e7d32' : 'text.primary',
                                                        textAlign: 'right'
                                                    }} 
                                                />
                                            )}
                                        </Box>
                                    )
                                }
                            ]}
                            rowData={[
                                { name: 'Material Costs (Brick, Sand, Cement)', formattedCost: formatCurrency(totals.matTotal), value: totals.matTotal, isModified: modifiedSections.has('materials') },
                                { name: 'RCC (Steel, Concrete)', formattedCost: formatCurrency(totals.rccTotal), value: totals.rccTotal, isModified: modifiedSections.has('rcc') },
                                { name: 'Sub-Structure Construction', formattedCost: formatCurrency(totals.subStructureTotal), value: totals.subStructureTotal, isModified: modifiedSections.has('subStructure') },
                                { name: 'Bore Well', formattedCost: formatCurrency(totals.borewellTotal), value: totals.borewellTotal, isModified: modifiedSections.has('borewell') },
                                { name: 'Structural Labour Charges', formattedCost: formatCurrency(totals.labourTotal), value: totals.labourTotal, isModified: modifiedSections.has('labour') },
                                { name: 'Tiles & Flooring', formattedCost: formatCurrency(totals.tilesTotal), value: totals.tilesTotal, isModified: modifiedSections.has('finishes') },
                                { name: 'Painting & Finishing', formattedCost: formatCurrency(totals.paintTotal), value: totals.paintTotal, isModified: modifiedSections.has('finishes') },
                                { name: 'Plumbing & Sanitary', formattedCost: formatCurrency(totals.plumbingTotal), value: totals.plumbingTotal, isModified: modifiedSections.has('plumbing') },
                                { name: 'Electrical', formattedCost: formatCurrency(totals.electricalTotal), value: totals.electricalTotal, isModified: modifiedSections.has('electrical') },
                                { name: 'Doors & Windows', formattedCost: formatCurrency(totals.openingsTotal), value: totals.openingsTotal, isModified: modifiedSections.has('openings') },
                                { name: 'Carpentry (Other)', formattedCost: formatCurrency(totals.carpentryTotal), value: totals.carpentryTotal, isModified: modifiedSections.has('carpentry') },
                                { name: 'Additional Site Works', formattedCost: formatCurrency(totals.additionalTotal), value: totals.additionalTotal, isModified: modifiedSections.has('additionalCosts') },
                                { name: 'Apply Discount (Excl. Furniture):', formattedCost: `-${formatCurrency(totals.discountAmount)}`, value: totals.discountAmount, isDiscount: true, isModified: modifiedSections.has('discount') },
                                { name: 'Subtotal (Construction)', formattedCost: formatCurrency(totals.subTotalExclFurniture), value: totals.subTotalExclFurniture, isSubtotal: true },
                                { name: 'Furniture & Interiors', formattedCost: formatCurrency(totals.furnitureTotal), value: totals.furnitureTotal, isFurniture: true },
                            ].filter(row => row.value > 0 || row.isDiscount || row.isSubtotal || row.isFurniture)}
                            headerSx={{ bgcolor: '#29B0A1', '& th': { color: 'white', fontWeight: 800 } }}
                        />
                    </Box>

                    <Box sx={{ p: 2, bgcolor: '#29B0A1', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        {/* SubTitle + Description for grand total row */}
                        <Box>
                            <SubTitle subtitle="GRAND TOTAL" sx={{ mb: 0, color: 'white', fontWeight: 900 }} />
                            {totals.discountAmount > 0 && (
                                <Typography sx={{ fontSize: '11px', color: '#e0f2f1', fontWeight: 700, mt: 0.5 }}>
                                    (Saved {formatCurrency(totals.discountAmount)})
                                </Typography>
                            )}
                        </Box>
                        <SubTitle subtitle={formatCurrency(totals.grandTotal)} sx={{ mb: 0, color: '#e0f2f1', fontWeight: 900, fontSize: '1.5rem' }} />
                    </Box>
                </Paper>
            </Box>
        </Box>
    );
};

export default CostSummaryTab;
