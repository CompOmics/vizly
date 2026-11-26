<script setup lang="ts">
import * as d3 from 'd3'
import { ref, reactive, watch, computed, onMounted } from 'vue'
import { defaultModificationColors } from '../utils/modificationColors'

// Types
interface ModificationType {
    text: string
    value: string
    count: number
}

interface Modification {
    modificationType: string
    modificationName: string
    modifiedResidue: string
    unimodModificationName: string
    source: string
    unimodId: string
    uniprotPosition: number
    peptides: unknown[]
}

interface PtmMapEntry {
    show: boolean
    color: string
}

// Vertical stacking layout for PTM site dots (see placeSite/initProteinBlock below).
const stackSpacing = 10        // vertical gap between dots stacked at the same position
const stackBaselineMargin = 20 // gap between the baseline dot row and the axis/sequence text
const stackTopPadding = 10     // headroom above the topmost dot so it isn't clipped
const minChartHeight = 80      // floor for chart_height (plot area, excludes axis/label margin); keeps room for residue letters

const colorScheme = [
    '#ff681e',
    '#5a2a82',
    '#3abbba',
    '#1b2944',
    'gray',
    'green',
    'red',
    'black'
]

const props = withDefaults(defineProps<{
    sequence: string
    modifications: Modification[]
    modificationColors?: Record<string, string> | null
    /** Modification types (e.g. 'Post-translational') shown initially; null shows all. */
    defaultSelectedTypes?: string[] | null
}>(), {
    modificationColors: null,
    defaultSelectedTypes: () => ['Post-translational', 'Chemical derivative'],
})

const activeColors = computed<Record<string, string>>(() => ({
    ...defaultModificationColors,
    ...(props.modificationColors ?? {}),
}))

// Reactive state
const seqarray = ref<string[]>([])
const xScale = ref<d3.ScaleLinear<number, number>>(d3.scaleLinear())
const xAxis = ref<d3.Axis<d3.NumberValue>>(d3.axisBottom(d3.scaleLinear()))
const zoom = ref<any>(null)
const svg = ref<any>(null)
const svg2 = ref<any>(null)
const ptmSites = ref<any>(null)
const proteinseq = ref<any>(null)
const maxPeptideCount = ref(0)
const chart_width = ref(0)
const chart_height = ref(0)
const ptmTypes = ref<string[]>([])
const ptmMap = reactive<Record<string, PtmMapEntry>>({})
const ptmSitesGroup = ref<any>(null)
const gradDefs = ref<any>(null)
const modificationsSorted = ref<Modification[]>([])
const modificationTypes = ref<ModificationType[]>([])
const selectedPtmTypes = ref<string[]>([])

// TODO move to some kind of util module
function setModificationTypes(modList: Modification[]): ModificationType[] {
    const modTypeList: ModificationType[] = []
    modList.forEach((element) => {
        const index = modTypeList.findIndex(mod => mod.text === element.modificationType)
        if (index !== -1) {
            modTypeList[index].count++
        } else {
            modTypeList.push({
                text: element.modificationType,
                value: element.modificationType.replace(/ |,|-|\./g, '_').toLowerCase(),
                count: 1
            })
        }
    })
    return modTypeList
}

function setProteinSequenceAndPSites(sequence: string) {
    seqarray.value = sequence.split('')
}

// Largest number of modifications stacked at any single sequence position —
// determines how tall the plot needs to be to avoid clipping the stack.
function computeMaxStackCount(mods: Modification[]): number {
    const counts: Record<number, number> = {}
    let max = 1
    for (const m of mods) {
        const count = (counts[m.uniprotPosition] ?? 0) + 1
        counts[m.uniprotPosition] = count
        if (count > max) max = count
    }
    return max
}

function formatModificationType(modType: string): string {
    return modType.replace(/ |,|\.|-/g, '_').toLowerCase()
}

// modifications whose type is currently ticked in the legend
function visibleModifications(): Modification[] {
    const selected = new Set(selectedPtmTypes.value)
    return modificationsSorted.value.filter(m => selected.has(formatModificationType(m.modificationType)))
}

// plot height needed for the tallest stack among the visible modifications
function requiredHeight(): number {
    const maxStack = computeMaxStackCount(visibleModifications())
    return Math.max(minChartHeight, stackBaselineMargin + (maxStack - 1) * stackSpacing + stackTopPadding)
}

function getColorMap(ptmTypeList: string[]): Record<string, string> {
    const colorMapping: Record<string, string> = {}
    for (const ptm in ptmTypeList) {
        colorMapping[ptmTypeList[ptm]] = colorScheme[Number(ptm) % colorScheme.length]
    }
    return colorMapping
}

/**
 * Assign a color and visibility status to every type of PTM in the modifications list.
 */
function createPtmMapping() {
    ptmTypes.value = [...new Set(modificationsSorted.value.map(x => x.modificationName))]
    const colorMap = getColorMap(ptmTypes.value)
    for (const ptmType of ptmTypes.value) {
        ptmMap[ptmType] = { show: true, color: colorMap[ptmType] }
    }
}

function initProteinBlock() {
    const margin = { top: 0, right: 40, bottom: 42, left: 40 }
    const svg_width = (document.getElementById('proteinBlock') as HTMLElement).offsetWidth
    const maxStackCount = computeMaxStackCount(visibleModifications())
    const requiredChartHeight = stackBaselineMargin + (maxStackCount - 1) * stackSpacing + stackTopPadding
    chart_height.value = Math.max(minChartHeight, requiredChartHeight)
    const svg_height = chart_height.value + margin.top + margin.bottom
    const moveXaxis = 0
    chart_width.value = svg_width - margin.left - margin.right
    const xMax = props.sequence.length
    const xMin = 1

    xScale.value = d3
        .scaleLinear()
        .range([0, chart_width.value])
        .nice()
        .domain([xMin, xMax])

    xAxis.value = d3.axisBottom(xScale.value)

    zoom.value = d3
        .zoom()
        .scaleExtent([1, (4 / 120) * props.sequence.length])
        .translateExtent([
            [0, 0],
            [chart_width.value, chart_height.value]
        ])
        .on('zoom', zoomed)

    svg.value = d3
        .select('#proteinBlock')
        .append('svg')
        .attr('width', svg_width)
        .attr('height', svg_height)
        .style('background-color', 'white')
        .append('g')
        .attr('transform', `translate(${margin.left},${margin.top})`)

    svg2.value = svg.value
        .append('svg')
        .attr('width', chart_width.value)
        .attr('height', chart_height.value)
        .append('g')
        .call(zoom.value)

    svg2.value
        .append('rect')
        .attr('width', chart_width.value)
        .attr('height', chart_height.value)
        .style('fill', 'white')

    svg.value
        .append('g')
        .classed('xAxis', true)
        .attr('transform', `translate(0,${chart_height.value + moveXaxis})`)
        .call(xAxis.value)

    svg.value
        .append('text')
        .attr('class', 'x label')
        .attr('text-anchor', 'middle')
        .attr('x', chart_width.value / 2)
        .attr('y', chart_height.value + 30)
        .text('Protein Sequence')
        .style('font-size', '13px')
        .style('font-family', 'Arial')
}

function renderProteinSeq() {
    proteinseq.value = svg2.value
        .append('g')
        .selectAll('text')
        .data(seqarray.value)
        .enter()
        .append('text')
        .attr('y', chart_height.value - 2)
        .text((d: string) => d)
        .attr('x', (_d: string, i: number) => xScale.value(i + 1))
        .style('font-size', '13px')
        .style('x', '5')
        .attr('text-anchor', 'middle')
        .attr('visibility', 'hidden')
}

function createCompass() {
    svg.value
        .append('circle')
        .attr('cx', chart_width.value - 64)
        .attr('cy', 15)
        .attr('r', 10)
        .style('fill', 'white')
        .style('stroke', '#666666')
        .style('stroke-width', '1')
        .on('mouseover', function(this: SVGCircleElement) { d3.select(this).style('fill', '#bdbdbd') })
        .on('mouseout', function(this: SVGCircleElement) { d3.select(this).style('fill', 'white') })
        .on('click', applyReset)

    svg.value
        .append('circle')
        .attr('class', 'designInButton')
        .attr('cx', chart_width.value - 64)
        .attr('cy', 15)
        .attr('r', 3)
        .style('fill', 'none')
        .style('stroke', '#666666')
        .style('stroke-width', '2')

    svg.value
        .append('circle')
        .attr('cx', chart_width.value - 42)
        .attr('cy', 15)
        .attr('r', 10)
        .style('fill', 'white')
        .style('stroke', '#666666')
        .style('stroke-width', '1')
        .on('mouseover', function(this: SVGCircleElement) { d3.select(this).style('fill', '#bdbdbd') })
        .on('mouseout', function(this: SVGCircleElement) { d3.select(this).style('fill', 'white') })
        .on('click', zoomINbuttonAction)

    svg.value
        .append('line')
        .attr('class', 'designInButton')
        .attr('stroke-width', 2)
        .attr('stroke', '#666666')
        .attr('x1', chart_width.value - 46)
        .attr('y1', 15)
        .attr('x2', chart_width.value - 38)
        .attr('y2', 15)

    svg.value
        .append('line')
        .attr('class', 'designInButton')
        .attr('stroke-width', 2)
        .attr('stroke', '#666666')
        .attr('x1', chart_width.value - 42)
        .attr('y1', 11)
        .attr('x2', chart_width.value - 42)
        .attr('y2', 19)

    svg.value
        .append('circle')
        .attr('cx', chart_width.value - 86)
        .attr('cy', 15)
        .attr('r', 10)
        .style('fill', 'white')
        .style('stroke', '#666666')
        .style('stroke-width', '1')
        .on('mouseover', function(this: SVGCircleElement) { d3.select(this).style('fill', '#bdbdbd') })
        .on('mouseout', function(this: SVGCircleElement) { d3.select(this).style('fill', 'white') })
        .on('click', zoomOUTbuttonAction)

    svg.value
        .append('line')
        .attr('class', 'designInButton')
        .attr('stroke-width', 2)
        .attr('stroke', '#666666')
        .attr('x1', chart_width.value - 90)
        .attr('y1', 15)
        .attr('x2', chart_width.value - 82)
        .attr('y2', 15)

    const panLeftx = chart_width.value - 118
    svg.value
        .append('path')
        .attr('d', `M${panLeftx} 14 l20 -12 a100,40 0 0,0 0,24z`)
        .style('fill', 'white')
        .style('stroke', '#666666')
        .style('stroke-width', '1')
        .on('mouseover', function(this: SVGPathElement) { d3.select(this).style('fill', '#bdbdbd') })
        .on('mouseout', function(this: SVGPathElement) { d3.select(this).style('fill', 'white') })
        .on('click', panLeftbuttonAction)

    const panRightx = chart_width.value - 10
    svg.value
        .append('path')
        .attr('d', `M${panRightx} 14 l-20 -12 a100,40 0 0,1 0,24z`)
        .style('fill', 'white')
        .style('stroke', '#666666')
        .style('stroke-width', '1')
        .on('mouseover', function(this: SVGPathElement) { d3.select(this).style('fill', '#bdbdbd') })
        .on('mouseout', function(this: SVGPathElement) { d3.select(this).style('fill', 'white') })
        .on('click', panRightbuttonAction)
}

function createPtmSites() {
    ptmSitesGroup.value = svg2.value.append('g').attr('id', 'circles')
}

// Only the modifications whose type is ticked are drawn. Every selection change re-stacks the
// visible ones from the baseline up, so groups never float above gaps left by hidden types.
let tooltip: d3.Selection<HTMLDivElement, unknown, HTMLElement, any> | null = null

function renderPtmSites() {
    const visible = visibleModifications()

    // stack position of every visible dot: n-th dot at a sequence position sits n steps above the baseline
    const stackCount: Record<number, number> = {}
    const yOf = new Map<Modification, number>()
    for (const m of visible) {
        const n = stackCount[m.uniprotPosition] ?? 0
        stackCount[m.uniprotPosition] = n + 1
        yOf.set(m, (chart_height.value - stackBaselineMargin) - n * stackSpacing)
    }

    // keep the current zoom/pan when redrawing
    const currentX = d3.zoomTransform(svg2.value.node()).rescaleX(xScale.value)
    const indexOf = new Map(modificationsSorted.value.map((m, i) => [m, i]))

    const sites = ptmSitesGroup.value.selectAll('.site').data(visible, (d: Modification) => indexOf.get(d))

    sites.exit().remove()

    sites.select('circle')
        .transition()
        .duration(300)
        .attr('cy', (d: Modification) => yOf.get(d))

    const entered = sites.enter().append('g').classed('site', true)
    entered
        .append('circle')
        .attr('r', 4)
        .attr('cx', (d: Modification) => currentX(d.uniprotPosition))
        .attr('cy', (d: Modification) => yOf.get(d))
        .attr('class', (d: Modification) => formatModificationType(d.modificationType))
        .style('fill', (d: Modification) => activeColors.value[d.modificationType] ?? '#888888')
        .style('stroke', (d: Modification) => activeColors.value[d.modificationType] ?? '#888888')
        .style('stroke-width', '2')
        .on('mouseover', (event: MouseEvent, d: Modification) => {
            if (!tooltip) return
            tooltip.transition().duration(200).style('opacity', 0.9)
            tooltip
                .style('left', event.pageX + 'px')
                .style('top', (event.pageY - 28) + 'px')
                .html(
                    `<p> Modified residue: ${d.modifiedResidue}<br />` +
                    `${d.modificationType}: ${d.unimodModificationName}<br/>` +
                    `Source: ${d.source}<br />` +
                    `Unimod ID: ${d.unimodId}<br/>` +
                    `UP position: ${d.uniprotPosition}<br/></p>`
                )
        })
        .on('mouseout', () => {
            tooltip?.transition().duration(500).style('opacity', 0)
        })

    ptmSites.value = entered.merge(sites)
}

function createGradientDef() {
    gradDefs.value = svg2.value.append('defs')
}

function renderGradients() {
    const gradients = gradDefs.value.selectAll('linearGradient').data(
        modificationsSorted.value.filter(m => ptmMap[m.modificationName].show),
        (d: Modification) => modificationsSorted.value.indexOf(d)
    )

    gradients
        .enter()
        .append('linearGradient')
        .attr('id', (d: Modification) => 'grad_' + modificationsSorted.value.indexOf(d))
        .attr('x1', '0%')
        .attr('x2', '0%')
        .attr('y1', '100%')
        .attr('y2', '0%')
        .each(setGrad)

    gradients.exit().remove()
}

function setGrad(this: SVGLinearGradientElement, d: Modification) {
    const grad = d3.select(this)
    let colorSize = 0
    if (maxPeptideCount.value > 0) {
        colorSize = ((d.peptides as unknown[]).length * 100) / maxPeptideCount.value
    }
    const ptmColor = ptmMap[d.modificationName].color

    grad.append('stop').attr('offset', colorSize + '%').style('stop-color', ptmColor)
    grad.append('stop').attr('offset', colorSize + '%').style('stop-color', 'white')

    if (colorSize === 100) {
        grad.append('stop').attr('offset', colorSize + '%').style('stop-color', 'white')
    } else {
        grad.append('stop').attr('offset', '100%').style('stop-color', 'white')
    }
}

function applyReset() {
    svg2.value.transition().duration(2000).call(zoom.value.transform, d3.zoomIdentity)
}

function zoomINbuttonAction() {
    svg2.value.transition().duration(200).call(zoom.value.scaleBy, 1.5)
}

function zoomOUTbuttonAction() {
    svg2.value.transition().duration(200).call(zoom.value.scaleBy, 0.66)
}

function panLeftbuttonAction() {
    svg2.value.transition().duration(500).call(zoom.value.translateBy, (10 * 1200) / props.sequence.length, 0)
}

function panRightbuttonAction() {
    svg2.value.transition().duration(500).call(zoom.value.translateBy, (-10 * 1200) / props.sequence.length, 0)
}

function zoomed(event: d3.D3ZoomEvent<SVGElement, unknown>) {
    const new_xScale = event.transform.rescaleX(xScale.value)
    svg.value.select('.xAxis').call((xAxis.value as any).scale(new_xScale))
    ptmSites.value.selectAll('circle').attr('cx', (d: Modification) => new_xScale(d.uniprotPosition))
    proteinseq.value.attr('x', (_d: string, i: number) => new_xScale(i + 1))
    if (new_xScale.domain()[1] - new_xScale.domain()[0] >= 100) {
        proteinseq.value.attr('visibility', 'hidden')
    } else {
        proteinseq.value.attr('visibility', 'visible')
    }
}

function renderProteinView() {
    initProteinBlock()
    createPtmSites()
    renderPtmSites()
    createGradientDef()
    renderGradients()
    renderProteinSeq()
    createCompass()
}

function prepareData() {
    modificationTypes.value = setModificationTypes(props.modifications)
    modificationsSorted.value = [...props.modifications].sort((a, b) => {
        const a_type = a.modificationType.toLowerCase()
        const b_type = b.modificationType.toLowerCase()
        return a_type > b_type ? 1 : a_type < b_type ? -1 : 0
    })
    // keep the user's selection across re-renders, otherwise start from the defaults;
    // if none of the defaults occur in the data, show everything rather than an empty plot
    const available = modificationTypes.value.map(t => t.value)
    const kept = selectedPtmTypes.value.filter(v => available.includes(v))
    if (kept.length) {
        selectedPtmTypes.value = kept
        return
    }
    const wanted = props.defaultSelectedTypes
        ? props.defaultSelectedTypes.map(formatModificationType).filter(v => available.includes(v))
        : []
    selectedPtmTypes.value = wanted.length ? wanted : available
}

function renderAll() {
    const block = document.getElementById('proteinBlock')
    if (!block || !props.sequence) return
    d3.select(block).selectAll('*').remove()
    d3.selectAll('.tooltip-protein-sequence').remove()
    tooltip = d3.select('body').append('div').attr('class', 'tooltip-protein-sequence').style('opacity', 0)
    Object.keys(ptmMap).forEach(k => delete ptmMap[k])
    prepareData()
    setProteinSequenceAndPSites(props.sequence)
    createPtmMapping()
    renderProteinView()
}

// Lifecycle
onMounted(renderAll)

watch(() => [props.sequence, props.modifications], renderAll)

// Redraw on every selection change. When the tallest stack changes, the plot height changes,
// so the whole chart is rebuilt (keeping the current zoom); otherwise the dots just re-stack.
watch(selectedPtmTypes, () => {
    if (!svg2.value || !ptmSitesGroup.value) return
    if (requiredHeight() === chart_height.value) {
        renderPtmSites()
        return
    }
    const block = document.getElementById('proteinBlock')
    if (!block) return
    const transform = d3.zoomTransform(svg2.value.node())
    d3.select(block).selectAll('*').remove()
    renderProteinView()
    svg2.value.call(zoom.value.transform, transform)
})
</script>
<template lang="pug">
div.stacked-dot-plot
    .stacked-dot-plot__chart(id="proteinBlock")
    .stacked-dot-plot__legend
        label.stacked-dot-plot__option(v-for="opt in modificationTypes" :key="opt.value")
            input(type="checkbox" v-model="selectedPtmTypes" :value="opt.value")
            span.stacked-dot-plot__swatch(:style="{ background: activeColors[opt.text] ?? '#888888' }")
            | {{ opt.text }} ({{ opt.count }})
</template>
<style lang="scss">
.stacked-dot-plot {
    display: flex;
    flex-direction: column;
    gap: 0;
}
.stacked-dot-plot__chart {
    width: 100%;
    min-width: 0;
}
// legend sits under the plot so the plot keeps the full width
.stacked-dot-plot__legend {
    display: grid;
    grid-template-rows: repeat(2, auto);      // 2 labels per column, filled top to bottom
    grid-template-columns: repeat(5, max-content); // columns hug their labels
    grid-auto-flow: column;
    gap: 4px 14px;
    justify-content: center; // centred under the plot
    font-size: 13px;
}
.stacked-dot-plot__option {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
}
.stacked-dot-plot__swatch {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
}
.tooltip-protein-sequence {
    position: absolute;
    text-align: left;
    width: auto;
    height: auto;
    padding: 2px;
    font-size: 12px;
    background: lightsteelblue;
    border: 1px solid black;
    border-radius: 3px;
    pointer-events: none;
}
</style>
