<script setup lang="ts">
import { ref, watch, onMounted, useTemplateRef, type PropType } from 'vue'
import * as d3 from 'd3'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'

const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const { setPeptide, chosenPeptide } = setHighlightedPeptideService()

const peptideCoverage = useTemplateRef('peptide-coverage')
const sequence = ref<string[] | null>(null)
const peptidesFormatted = ref(null)
const peptideCoverageLine = ref(null)
const props = defineProps({
    items: {
        type: Array as PropType<any[]>,
        default: () => []
    },
    sequence: {
        type: String,
        default: ''
    },
    showXAxis: {
        type: Boolean,
        default: false
    },
    tooltipContent: {
        type: Function as PropType<(d: Record<string, any>) => string>,
        default: null
    },
    colorByField: {
        type: String,
        default: null
    },
    modificationMarker: {
        type: String as PropType<'line' | 'circle' | 'star'>,
        default: 'circle'
    },
    modificationColor: {
        type: String,
        default: '#f43c09'
    },
    modificationColors: {
        type: Object as PropType<Record<string, string> | null>,
        default: null
    },
    modificationColorKey: {
        type: String,
        default: 'unimod_name'
    },
    showRowLabels: {
        type: Boolean,
        default: false
    },
    rowLabelField: {
        type: String,
        default: 'peptide_sequence'
    }
})
let x: d3.ScaleLinear<number, number>,
    y: d3.ScaleLinear<number, number>,
    svg: any,
    xAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null,
    zoom: any, tooltip: any, clickedPeptide: any = null
let flatModData: Array<{ modPos: number; y: number; colorKey: string | null }> = []

const getModColor = (d: { colorKey: string | null }): string => {
    if (d.colorKey !== null && props.modificationColors) {
        return props.modificationColors[d.colorKey] ?? props.modificationColor
    }
    return props.modificationColor
}
let margin = { top: 0, right: 40, bottom: 40, left: 40 }
const lineHeight = 6
const rowGap = 2
const rowSpacingPx = lineHeight + rowGap
let svg_width=0, svg_height=0, chart_width=0, chart_height=0, moveXaxis=0

watch(
    () => [props.items, props.sequence],
    () => {
        setSequence()
        setPeptidesArray()
        setPepCoverage()
        setPlotParams()
        initPlot()
    },
    { deep: true }
)
watch(
    finalDomain,
    () => {
        if (lastUpdater.value !== peptideCoverage) {
            console.log('finalDomain', finalDomain)
            if (svg) {
                svg.transition().duration(100).call(zoom.transform, d3.zoomIdentity
                    .scale(chart_width / (x(finalDomain[1]) - x(finalDomain[0])))
                    .translate(-x(finalDomain[0]), 0))
            }
        }
    }
)

const setPepCoverage = () => {
    // set array with number of elements equal to sequence length and set values to 0
    let pepCoverage = Array.apply(null,Array(props.sequence.length)).map(Number.prototype.valueOf, 0)
    props.items.forEach((pep, index) => {
        for(let i = pep.peptide_start -1; i <pep.peptide_end; i++){
            pepCoverage[i] = pepCoverage[i]+1
        }
    })
    peptideCoverageLine.value = pepCoverage
}
interface Peptide {
    peptide_start: number
    peptide_end: number
    y?: number
}

// Check if two ranges overlap
const isInRange = (start1: number, end1: number, start2: number, end2: number): boolean => {
    return !(end1 < start2 || start1 > end2)
}

// Check if peptide overlaps with any peptide in the row
const isInRow = (peptide: Peptide, peptidesRow: Peptide[]): boolean => {
    return peptidesRow.some(p => 
        isInRange(peptide.peptide_start, peptide.peptide_end, p.peptide_start, p.peptide_end)
    )
}

const setPeptidesArray = (): void => {
    console.log('setPeptidesArray')
    const peptides = props.items as Peptide[]
    const peptidesArray: Peptide[][] = []
    const peptidesArrayIndex: number[][] = []
    
    peptides.forEach((peptide, index) => {
        // Find first available row (no overlap)
        let rowIndex = peptidesArray.findIndex(row => !isInRow(peptide, row))
        
        // Create new row if none available
        if (rowIndex === -1) {
            rowIndex = peptidesArray.length
            peptidesArray[rowIndex] = []
            peptidesArrayIndex[rowIndex] = []
        }
        
        peptidesArray[rowIndex].push(peptide)
        peptidesArrayIndex[rowIndex].push(index)
        peptide.y = rowIndex
    })
    
    peptidesFormatted.value = peptides
}
const setSequence = () => {
    sequence.value = props.sequence.split('')
}
const setPlotParams = () => {
    const maxRow = peptidesFormatted.value
        ? Math.max(0, ...(peptidesFormatted.value as unknown as any[]).map((o: any) => o.y ?? 0))
        : 0
    const axisSpace = props.showXAxis ? 25 : 0
    margin.left = props.showRowLabels ? 130 : 40
    svg_width = peptideCoverage.value.offsetWidth
    chart_width = svg_width - margin.left - margin.right
    svg_height = (maxRow + 2) * rowSpacingPx + margin.bottom + axisSpace
    chart_height = svg_height
    moveXaxis = 0
}

const defaultTooltipContent = (d: Record<string, any>): string => `
    <div class="close-btn">✕</div>
    <p>Sequence: ${d.peptide_sequence}</p>
    <p>Modification position: ${d.peptide_modification_position}</p>
    <p>Modified residue: ${d.peptide_sequence.substring(d.peptide_modification_position - 1, d.peptide_modification_position)}</p>
    <div>Start: ${d.peptide_start}</div>
    <div>End: ${d.peptide_end}</div>
    <div>Project: <a href="https://www.ebi.ac.uk/pride/archive/projects/${d.project_id}">${d.project_id}</a></div>
    <div>Project frequency: ${d.project_frequency}</div>
    ${d.usi_string ? `<div>USI: <a href="https://www.ebi.ac.uk/pride/archive/usi?usi=${d.usi_string}" target="_blank">-></a></div>` : '<div> - </div>'}
`

const clearClickedPeptideHighlight = () => {
    if (clickedPeptide) {
        clickedPeptide.style('opacity', 0)
        clickedPeptide = null
    }
}

const closeTooltip = () => {
    clearClickedPeptideHighlight()
    if (tooltip) {
        tooltip.transition()
            .duration(500)
            .style('visibility', 'hidden')
            .style('opacity', 0)
    }
}

const initPlot = () => {
    // minimum and maximum x axis values
    let xMax = sequence.value.length,
        xMin = 1;
    x = d3.scaleLinear()
        .domain([xMin, xMax])
        .range([0, chart_width]).nice()
    const maxRow = Math.max(0, ...(peptidesFormatted.value as unknown as any[]).map((o: any) => o.y ?? 0))
    y = d3.scaleLinear()
        .domain([0, Math.max(1, maxRow)])
        .range([chart_height - margin.bottom - rowSpacingPx, rowSpacingPx])
    zoom = d3.zoom()
        .scaleExtent([1, 4/120*sequence.value.length]) //1,50
        .translateExtent([[0,0],[chart_width,chart_height]])
        .extent([[0,0],[chart_width,chart_height]])
        .on('zoom', zoomed)
        .on('end', (event) => {
            console.log('zoom end', event)
            const { sourceEvent } = event
            if(sourceEvent !== null) {
                finalDomainSetter()
            }
        });
    tooltip = d3
        .select('body')
        .append('div')
        .attr('class', 'peptide-coverage-tooltip')
        .style('visibility', 'hidden')
        .style('pointer-events', 'auto')

    svg = d3.select(peptideCoverage.value)
        .append('svg')
        .attr('width', svg_width)
        .attr('height', svg_height)
        .style("background-color", "white")
        .append("g")
        .attr("transform", `translate(${margin.left}, ${margin.top})`)

    // xAxis = svg.append('g')
    //     .attr('transform', `translate(0, ${chart_height-20})`)
    //     .call(d3.axisBottom(x))
    // yAxis = svg.append('g')
    //     .attr('transform', `translate(${margin.left},0)`)
    //     .call(d3.axisLeft(y))
    const listenerRect = svg.append('rect')
        .attr('class','listener-rect')
        .attr('x', 0)
        .attr('y', -margin.top)
        .attr('width', chart_width)
        .attr('height', chart_height)
        .style('opacity', 0)
        .call(zoom)
        .on('click', closeTooltip)
    const strokeColor = (() => {
        if (props.colorByField) {
            const field = props.colorByField
            const maxVal = Math.max(2, d3.max(peptidesFormatted.value as unknown as any[], (d: any) => d[field] as number) || 2)
            const scale = d3.scaleLinear<string>()
                .domain([1, maxVal])
                .range(['#3abbbb', '#1500ff'])
                .clamp(true)
            return (d: any) => scale(d[field])
        }
        return () => '#5e99c5'
    })()

    const peptidesGroup = svg.insert('g', '.listener-rect')
        .attr('class', 'peptides-group')
    const peptidesLines = peptidesGroup
        .selectAll('.peptide-line')
        .data(peptidesFormatted.value)
        .enter()
        .append('line')
        .attr('class', 'peptide-line')
        .attr('x1', (d: any) => x(d.peptide_start - 0.5))
        .attr('x2', (d: any) => x(d.peptide_end + 0.5))
        .attr('y1', (d: any) => y(d.y))
        .attr('y2', (d: any) => y(d.y))
        .attr('stroke', strokeColor)
        .attr('stroke-linecap', 'round')
        .attr('stroke-width', lineHeight)

    const modifsGroup = svg.insert('g', '.listener-rect')
        .attr('class','modifs-group')
    const rawModData = peptidesFormatted.value as unknown as any[]
    const isMultiMod = rawModData.some((d: any) => Array.isArray(d.peptide_modifications) && d.peptide_modifications.length > 0)
    flatModData = isMultiMod
        ? rawModData.flatMap((d: any) =>
            (d.peptide_modifications ?? []).map((m: any) => ({
                modPos: d.peptide_start + (m.modification_position ?? 0) - 0.5,
                y: d.y,
                colorKey: (m[props.modificationColorKey] ?? null) as string | null
            }))
        )
        : rawModData.map((d: any) => ({
            modPos: d.peptide_start + (d.peptide_modification_position ?? 0) - 0.5,
            y: d.y,
            colorKey: null
        }))
    const modMarker = props.modificationMarker
    if (modMarker === 'line') {
        modifsGroup
            .selectAll('.mod-marker')
            .data(flatModData)
            .enter()
            .append('line')
            .attr('class', 'mod-marker')
            .attr('x1', (d: any) => x(d.modPos - 0.5))
            .attr('x2', (d: any) => x(d.modPos + 0.5))
            .attr('y1', (d: any) => y(d.y))
            .attr('y2', (d: any) => y(d.y))
            .attr('stroke', (d: any) => getModColor(d))
            .attr('stroke-width', lineHeight)
    } else if (modMarker === 'circle') {
        modifsGroup
            .selectAll('.mod-marker')
            .data(flatModData)
            .enter()
            .append('circle')
            .attr('class', 'mod-marker')
            .attr('cx', 0).attr('cy', 0)
            .attr('r', lineHeight / 2)
            .attr('fill', (d: any) => getModColor(d))
            .attr('transform', (d: any) => `translate(${x(d.modPos)}, ${y(d.y)})`)
    } else if (modMarker === 'star') {
        const starPath = d3.symbol().type(d3.symbolStar).size(lineHeight * 6)()
        modifsGroup
            .selectAll('.mod-marker')
            .data(flatModData)
            .enter()
            .append('path')
            .attr('class', 'mod-marker')
            .attr('d', starPath)
            .attr('fill', (d: any) => getModColor(d))
            .attr('transform', (d: any) => `translate(${x(d.modPos)}, ${y(d.y)})`)
    }

    const transparentGroup = svg.append('g')
        .attr('class','transparent-group')
    const transparentLInes = transparentGroup
        .selectAll('.transparent-line')
        .data(peptidesFormatted.value)
        .enter()
        .append('line')
        .attr('class', 'transparent-line')
        .attr('x1', (d: any) => x(d.peptide_start - 0.5))
        .attr('x2', (d: any) => x(d.peptide_end + 0.5))
        .attr('y1', (d: any) => y(d.y))
        .attr('y2', (d: any) => y(d.y))
        .attr('stroke', 'steelblue')
        .attr('stroke-width', lineHeight)
        .style('opacity', 0)
        //.call(zoom)
        .on('click', (event: any, d: any) => {
            console.log('d', d)
            console.log('event.currentTarget', event.currentTarget)
            event.stopPropagation()
            closeTooltip()
            setPeptide(d)
            clickedPeptide = d3.select(event.currentTarget)
            clickedPeptide.style('opacity', 0.5)
            tooltip.transition()
                .duration(200)
                .style('visibility', 'visible')
                .style('opacity', 0.9)
                .style('z-index', 2) // z-index doesnt really work with d3
            tooltip
                .style('left', event.pageX + 10+ 'px')
                .style('top', event.pageY - 60 + 'px')
                .html((props.tooltipContent ?? defaultTooltipContent)(d as Record<string, any>))
            tooltip.select('.close-btn')
                .on('click', (e) => {
                    e.stopPropagation()
                    closeTooltip()
                })
        })
    const highlightGroup = svg.insert('g', ':first-child')
        .attr('class', 'highlight-region-group')
        .style('pointer-events', 'none')
    const highlightRect = highlightGroup
        .append('rect')
        .attr('class', 'highlight-region')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', chart_width)
        .attr('height', chart_height)
        .style('fill', 'rgba(255, 255, 255, 0.1)')
    xAxisGroup = null
    if (props.showXAxis) {
        xAxisGroup = svg.append('g')
            .attr('class', 'x-axis')
            .attr('transform', `translate(0, ${chart_height - margin.bottom})`)
            .style('pointer-events', 'none')
            .call(d3.axisBottom(x))
    }
    if (props.showRowLabels) {
        svg.selectAll('.row-label')
            .data(peptidesFormatted.value)
            .enter()
            .append('text')
            .attr('class', 'row-label')
            .attr('x', -8)
            .attr('y', (d: any) => y(d.y))
            .attr('text-anchor', 'end')
            .attr('dominant-baseline', 'middle')
            .attr('font-size', '11px')
            .attr('fill', '#334155')
            .text((d: any) => d[props.rowLabelField] ?? '')
    }
}
const emits = defineEmits(['zoomed'])
const zoomed = (event) => {
    closeTooltip()
    console.log('zoom peptideCoverage',event)
    const { transform, sourceEvent } = event
    console.log('peptideCoverage sourceEvent',sourceEvent)
    const newX = transform.rescaleX(x)

    if (xAxisGroup) {
        xAxisGroup.call(d3.axisBottom(newX))
    }
    svg.selectAll('.peptide-line')
        .attr('x1', (d: any) => newX(d.peptide_start - 0.5))
        .attr('x2', (d: any) => newX(d.peptide_end + 0.5))

    if (props.modificationMarker === 'line') {
        svg.selectAll('.mod-marker')
            .attr('x1', (d: any) => newX(d.modPos - 0.5))
            .attr('x2', (d: any) => newX(d.modPos + 0.5))
    } else {
        svg.selectAll('.mod-marker')
            .attr('transform', (d: any) => `translate(${newX(d.modPos)}, ${y(d.y)})`)
    }
    svg.selectAll('.transparent-line')
        .attr('x1', (d: any) => newX(d.peptide_start - 0.5))
        .attr('x2', (d: any) => newX(d.peptide_end + 0.5))
    svg.select('.x-axis-sequence')
        .attr("x", (d, i) => newX(i+1))
    if(sourceEvent !== null) {
        updateZone(newX.domain(), peptideCoverage)
        // finalDomainSetter()
        emits('zoomed', event)
    }

}

onMounted(() => {
    setSequence()
    setPeptidesArray()
    setPepCoverage()
    setPlotParams()
    initPlot()
})
</script>
<template lang="pug">
    div
        div(id="peptide-coverage" ref="peptide-coverage" class="protein_block" style="z-index: 0; position: relative;")
</template>
<style lang="scss">
.bar{
    background-color: #5E99C5;
}
.peptide-coverage-tooltip{
    z-index: 1;
    position: absolute;
    text-align: left;
    color: black;
    width: auto;
    height: auto;
    padding: 2px;
    font-size: 12px;
    background-color: rgb(191, 202, 241);
    border: 1px solid black;
    border-radius: 3px;
    pointer-events: none;
    // padding: 10px;
    // border-radius: 5px;
    box-shadow: 2px 2px 5px rgba(0,0,0,0.3);
    .close-btn{
        position: absolute;
        top: 5px;
        right: 10px;
        cursor: pointer;
        font-weight: bold;
        font-size: 16px; 
        line-height: 1;
        padding: 0 4px;
        margin-bottom: 10px;
    }
    p:nth-of-type(1){
        margin-top: 20px;
    }
}
</style>