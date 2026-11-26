import * as d3 from 'd3'

export interface CoveragePlotPeptide {
    peptide_start: number
    peptide_end: number
    peptide_sequence?: string
    peptide_modification_position?: number | null
    peptide_modifications?: Array<{ modification_position: number; [key: string]: any }>
    project_id?: string
    project_frequency?: number
    usi_string?: string | null
    y?: number
    [key: string]: any
}

export interface CoveragePlotOptions {
    items: CoveragePlotPeptide[]
    sequence: string
    showXAxis: boolean
    tooltipContent: ((d: Record<string, any>) => string) | null
    colorByField: string | null
    colorByFieldColors: Record<string, string> | null
    defaultPeptideColor: string
    modificationMarker: 'line' | 'circle' | 'star'
    modificationColor: string
    modificationColors: Record<string, string> | null
    modificationColorKey: string
    showRowLabels: boolean
    rowLabelField: string
    peptideCap: 'round' | 'square'
    onPeptideClick: ((peptide: CoveragePlotPeptide) => void) | null
    /** Tooltip dismissed by the user (✕ or click on the background), not by zooming or opening another one. */
    onTooltipClose: (() => void) | null
    onZoom: ((domain: [number, number], event: d3.D3ZoomEvent<SVGRectElement, unknown>) => void) | null
    onZoomEnd: (() => void) | null
}

const DEFAULT_OPTIONS: CoveragePlotOptions = {
    items: [],
    sequence: '',
    showXAxis: false,
    tooltipContent: null,
    colorByField: null,
    colorByFieldColors: null,
    defaultPeptideColor: '#5e99c5',
    modificationMarker: 'circle',
    modificationColor: '#f43c09',
    modificationColors: null,
    modificationColorKey: 'unimod_name',
    showRowLabels: false,
    rowLabelField: 'peptide_sequence',
    peptideCap: 'square',
    onPeptideClick: null,
    onTooltipClose: null,
    onZoom: null,
    onZoomEnd: null,
}

const defaultTooltipContent = (d: Record<string, any>): string => `
    <div class="close-btn">✕</div>
    <p>Sequence: ${d.peptide_sequence}</p>
    <p>Modification position: ${d.peptide_modification_position}</p>
    <p>Modified residue: ${d.peptide_sequence?.substring(d.peptide_modification_position - 1, d.peptide_modification_position)}</p>
    <div>Start: ${d.peptide_start}</div>
    <div>End: ${d.peptide_end}</div>
    <div>Project: <a href="https://www.ebi.ac.uk/pride/archive/projects/${d.project_id}">${d.project_id}</a></div>
    <div>Project frequency: ${d.project_frequency}</div>
    ${d.usi_string ? `<div>USI: <a href="https://www.ebi.ac.uk/pride/archive/usi?usi=${d.usi_string}" target="_blank">-></a></div>` : '<div> - </div>'}
`

// Check if two ranges overlap
const isInRange = (start1: number, end1: number, start2: number, end2: number): boolean => {
    return !(end1 < start2 || start1 > end2)
}

// Check if peptide overlaps with any peptide already placed in the row
const isInRow = (peptide: CoveragePlotPeptide, peptidesRow: CoveragePlotPeptide[]): boolean => {
    return peptidesRow.some(p =>
        isInRange(peptide.peptide_start, peptide.peptide_end, p.peptide_start, p.peptide_end)
    )
}

/**
 * Framework-agnostic peptide coverage track, rendered with D3 directly into a
 * container element. No Vue (or any other framework) dependency — usable from
 * plain JS/HTML, React, Angular, etc. See CoveragePlot.vue for the Vue wrapper.
 */
export class CoveragePlotCore {
    private container: HTMLElement
    private options: CoveragePlotOptions

    private sequence: string[] = []
    private peptidesFormatted: CoveragePlotPeptide[] = []
    private flatModData: Array<{ modPos: number; y: number; colorKey: string | null }> = []

    private x!: d3.ScaleLinear<number, number>
    private y!: d3.ScaleLinear<number, number>
    private svg: any = null
    private xAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
    private zoom: any = null
    private tooltip: any = null
    private clickedPeptide: any = null

    private margin = { top: 0, right: 40, bottom: 40, left: 40 }
    private readonly lineHeight = 6
    private readonly rowGap = 2
    private readonly rowSpacingPx = this.lineHeight + this.rowGap
    // Bars stop short of the full residue width so two peptides that are exactly
    // adjacent (same row, no overlap) still show a visible gap instead of fusing
    // into what looks like a single bar — most noticeable with 'square' peptideCap.
    private readonly peptideEdgeInset = 0.4

    private svg_width = 0
    private svg_height = 0
    private chart_width = 0
    private chart_height = 0

    constructor(container: HTMLElement, options: Partial<CoveragePlotOptions>) {
        this.container = container
        this.options = { ...DEFAULT_OPTIONS, ...options }
        this.render()
    }

    /** Merge new options in and re-render. */
    update(options: Partial<CoveragePlotOptions>): void {
        this.options = { ...this.options, ...options }
        this.render()
    }

    /** Externally drive the zoom transform (e.g. to sync with another chart). */
    setZoomDomain(domain: [number, number]): void {
        if (!this.svg || !this.zoom || !this.x) return
        this.svg.transition().duration(100).call(
            this.zoom.transform,
            d3.zoomIdentity
                .scale(this.chart_width / (this.x(domain[1]) - this.x(domain[0])))
                .translate(-this.x(domain[0]), 0)
        )
    }

    destroy(): void {
        this.tooltip?.remove()
        d3.select(this.container).selectAll('*').remove()
    }

    private render(): void {
        this.setSequence()
        this.setPeptidesArray()
        this.setPlotParams()
        this.initPlot()
    }

    private setSequence(): void {
        this.sequence = this.options.sequence.split('')
    }

    private setPeptidesArray(): void {
        const peptides = this.options.items
        const peptidesArray: CoveragePlotPeptide[][] = []

        peptides.forEach((peptide) => {
            let rowIndex = peptidesArray.findIndex(row => !isInRow(peptide, row))
            if (rowIndex === -1) {
                rowIndex = peptidesArray.length
                peptidesArray[rowIndex] = []
            }
            peptidesArray[rowIndex].push(peptide)
            peptide.y = rowIndex
        })

        this.peptidesFormatted = peptides
    }

    private setPlotParams(): void {
        const maxRow = Math.max(0, ...this.peptidesFormatted.map(o => o.y ?? 0))
        const axisSpace = this.options.showXAxis ? 25 : 0
        this.margin.left = this.options.showRowLabels ? 130 : 44
        this.svg_width = this.container.offsetWidth
        this.chart_width = this.svg_width - this.margin.left - this.margin.right
        this.svg_height = (maxRow + 2) * this.rowSpacingPx + this.margin.bottom + axisSpace
        this.chart_height = this.svg_height
    }

    private getModColor(d: { colorKey: string | null }): string {
        if (d.colorKey !== null && this.options.modificationColors) {
            return this.options.modificationColors[d.colorKey] ?? this.options.modificationColor
        }
        return this.options.modificationColor
    }

    private clearClickedPeptideHighlight(): void {
        if (this.clickedPeptide) {
            this.clickedPeptide.style('opacity', 0)
            this.clickedPeptide = null
        }
    }

    private closeTooltip = (): void => {
        this.clearClickedPeptideHighlight()
        if (this.tooltip) {
            this.tooltip.transition()
                .duration(500)
                .style('visibility', 'hidden')
                .style('opacity', 0)
        }
    }

    private dismissTooltip = (): void => {
        this.closeTooltip()
        this.options.onTooltipClose?.()
    }

    private initPlot(): void {
        if (this.tooltip) {
            this.tooltip.remove()
        }
        d3.select(this.container).selectAll('*').remove()

        const xMax = this.sequence.length
        // residue i occupies [i - 0.5, i + 0.5]: same domain as DotPlot/LinesChart/SequenceAxis, so tracks line up
        const x = d3.scaleLinear()
            .domain([0.5, xMax + 0.5])
            .range([0, this.chart_width])
        this.x = x

        const maxRow = Math.max(0, ...this.peptidesFormatted.map(o => o.y ?? 0))
        const y = d3.scaleLinear()
            .domain([0, Math.max(1, maxRow)])
            .range([this.chart_height - this.margin.bottom - this.rowSpacingPx, this.rowSpacingPx])
        this.y = y

        const zoom = d3.zoom()
            .scaleExtent([1, 4 / 120 * this.sequence.length])
            .translateExtent([[0, 0], [this.chart_width, this.chart_height]])
            .extent([[0, 0], [this.chart_width, this.chart_height]])
            .on('zoom', (event) => this.zoomed(event))
            .on('end', (event) => {
                const { sourceEvent } = event
                if (sourceEvent !== null) {
                    this.options.onZoomEnd?.()
                }
            })
        this.zoom = zoom

        this.tooltip = d3
            .select('body')
            .append('div')
            .attr('class', 'peptide-coverage-tooltip')
            .style('visibility', 'hidden')
            .style('pointer-events', 'auto')

        const svg = d3.select(this.container)
            .append('svg')
            .attr('width', this.svg_width)
            .attr('height', this.svg_height)
            .style('background-color', 'white')
            .append('g')
            .attr('transform', `translate(${this.margin.left}, ${this.margin.top})`)
        this.svg = svg

        svg.append('rect')
            .attr('class', 'listener-rect')
            .attr('x', 0)
            .attr('y', -this.margin.top)
            .attr('width', this.chart_width)
            .attr('height', this.chart_height)
            .style('opacity', 0)
            .call(zoom as any)
            .on('click', this.dismissTooltip)

        const strokeColor = ((): ((d: any) => string) => {
            if (this.options.colorByField && this.options.colorByFieldColors) {
                const field = this.options.colorByField
                const colors = this.options.colorByFieldColors
                return (d: any) => colors[String(d[field])] ?? this.options.defaultPeptideColor
            }
            if (this.options.colorByField) {
                const field = this.options.colorByField
                const maxVal = Math.max(2, d3.max(this.peptidesFormatted as unknown as any[], (d: any) => d[field] as number) || 2)
                const scale = d3.scaleSequential(d3.interpolateBlues)
                    .domain([0, maxVal])
                    .clamp(true)
                return (d: any) => scale(d[field])
            }
            return () => this.options.defaultPeptideColor
        })()

        const peptidesGroup = svg.insert('g', '.listener-rect')
            .attr('class', 'peptides-group')
        peptidesGroup
            .selectAll('.peptide-line')
            .data(this.peptidesFormatted)
            .enter()
            .append('line')
            .attr('class', 'peptide-line')
            .attr('x1', (d: any) => x(d.peptide_start - this.peptideEdgeInset))
            .attr('x2', (d: any) => x(d.peptide_end + this.peptideEdgeInset))
            .attr('y1', (d: any) => y(d.y))
            .attr('y2', (d: any) => y(d.y))
            .attr('stroke', strokeColor)
            // SVG has no literal "square" linecap that stays flush with x1/x2 — 'butt' is the
            // sharp-corner equivalent here, since 'square' would extend bars past their bounds.
            .attr('stroke-linecap', this.options.peptideCap === 'square' ? 'butt' : 'round')
            .attr('stroke-width', this.lineHeight)

        const modifsGroup = svg.insert('g', '.listener-rect')
            .attr('class', 'modifs-group')
        const rawModData = this.peptidesFormatted as unknown as any[]
        const isMultiMod = rawModData.some((d: any) => Array.isArray(d.peptide_modifications) && d.peptide_modifications.length > 0)
        this.flatModData = isMultiMod
            ? rawModData.flatMap((d: any) =>
                (d.peptide_modifications ?? []).map((m: any) => ({
                    modPos: d.peptide_start + (m.modification_position ?? 0) - 0.5,
                    y: d.y,
                    colorKey: (m[this.options.modificationColorKey] ?? null) as string | null
                }))
            )
            : rawModData.map((d: any) => ({
                modPos: d.peptide_start + (d.peptide_modification_position ?? 0) - 0.5,
                y: d.y,
                colorKey: null
            }))
        const modMarker = this.options.modificationMarker
        if (modMarker === 'line') {
            modifsGroup
                .selectAll('.mod-marker')
                .data(this.flatModData)
                .enter()
                .append('line')
                .attr('class', 'mod-marker')
                .attr('x1', (d: any) => x(d.modPos - 0.5))
                .attr('x2', (d: any) => x(d.modPos + 0.5))
                .attr('y1', (d: any) => y(d.y))
                .attr('y2', (d: any) => y(d.y))
                .attr('stroke', (d: any) => this.getModColor(d))
                .attr('stroke-width', this.lineHeight)
        } else if (modMarker === 'circle') {
            modifsGroup
                .selectAll('.mod-marker')
                .data(this.flatModData)
                .enter()
                .append('circle')
                .attr('class', 'mod-marker')
                .attr('cx', 0).attr('cy', 0)
                .attr('r', this.lineHeight / 2)
                .attr('fill', (d: any) => this.getModColor(d))
                .attr('transform', (d: any) => `translate(${x(d.modPos)}, ${y(d.y)})`)
        } else if (modMarker === 'star') {
            const starPath = d3.symbol().type(d3.symbolStar).size(this.lineHeight * 6)()
            modifsGroup
                .selectAll('.mod-marker')
                .data(this.flatModData)
                .enter()
                .append('path')
                .attr('class', 'mod-marker')
                .attr('d', starPath)
                .attr('fill', (d: any) => this.getModColor(d))
                .attr('transform', (d: any) => `translate(${x(d.modPos)}, ${y(d.y)})`)
        }

        const transparentGroup = svg.append('g')
            .attr('class', 'transparent-group')
        transparentGroup
            .selectAll('.transparent-line')
            .data(this.peptidesFormatted)
            .enter()
            .append('line')
            .attr('class', 'transparent-line')
            .attr('x1', (d: any) => x(d.peptide_start - this.peptideEdgeInset))
            .attr('x2', (d: any) => x(d.peptide_end + this.peptideEdgeInset))
            .attr('y1', (d: any) => y(d.y))
            .attr('y2', (d: any) => y(d.y))
            .attr('stroke', 'steelblue')
            .attr('stroke-width', this.lineHeight)
            .style('opacity', 0)
            .on('click', (event: any, d: any) => {
                event.stopPropagation()
                this.closeTooltip()
                this.options.onPeptideClick?.(d)
                this.clickedPeptide = d3.select(event.currentTarget)
                this.clickedPeptide.style('opacity', 0.5)
                this.tooltip.transition()
                    .duration(200)
                    .style('visibility', 'visible')
                    .style('opacity', 0.9)
                    .style('z-index', 2)
                this.tooltip
                    .style('left', event.pageX + 10 + 'px')
                    .style('top', event.pageY - 60 + 'px')
                    .html((this.options.tooltipContent ?? defaultTooltipContent)(d as Record<string, any>))
                this.tooltip.select('.close-btn')
                    .on('click', (e: MouseEvent) => {
                        e.stopPropagation()
                        this.dismissTooltip()
                    })
            })

        const highlightGroup = svg.insert('g', ':first-child')
            .attr('class', 'highlight-region-group')
            .style('pointer-events', 'none')
        highlightGroup
            .append('rect')
            .attr('class', 'highlight-region')
            .attr('x', 0)
            .attr('y', 0)
            .attr('width', this.chart_width)
            .attr('height', this.chart_height)
            .style('fill', 'rgba(255, 255, 255, 0.1)')

        this.xAxisGroup = null
        if (this.options.showXAxis) {
            this.xAxisGroup = svg.append('g')
                .attr('class', 'x-axis')
                .attr('transform', `translate(0, ${this.chart_height - this.margin.bottom})`)
                .style('pointer-events', 'none')
                .call(d3.axisBottom(x))
        }
        if (this.options.showRowLabels) {
            svg.selectAll('.row-label')
                .data(this.peptidesFormatted)
                .enter()
                .append('text')
                .attr('class', 'row-label')
                .attr('x', -8)
                .attr('y', (d: any) => y(d.y))
                .attr('text-anchor', 'end')
                .attr('dominant-baseline', 'middle')
                .attr('font-size', '11px')
                .attr('fill', '#334155')
                .text((d: any) => d[this.options.rowLabelField] ?? '')
        }
    }

    private zoomed(event: d3.D3ZoomEvent<SVGRectElement, unknown>): void {
        this.closeTooltip()
        const { transform, sourceEvent } = event
        const newX = transform.rescaleX(this.x)

        if (this.xAxisGroup) {
            this.xAxisGroup.call(d3.axisBottom(newX) as any)
        }
        this.svg.selectAll('.peptide-line')
            .attr('x1', (d: any) => newX(d.peptide_start - this.peptideEdgeInset))
            .attr('x2', (d: any) => newX(d.peptide_end + this.peptideEdgeInset))

        if (this.options.modificationMarker === 'line') {
            this.svg.selectAll('.mod-marker')
                .attr('x1', (d: any) => newX(d.modPos - 0.5))
                .attr('x2', (d: any) => newX(d.modPos + 0.5))
        } else {
            this.svg.selectAll('.mod-marker')
                .attr('transform', (d: any) => `translate(${newX(d.modPos)}, ${this.y(d.y)})`)
        }
        this.svg.selectAll('.transparent-line')
            .attr('x1', (d: any) => newX(d.peptide_start - this.peptideEdgeInset))
            .attr('x2', (d: any) => newX(d.peptide_end + this.peptideEdgeInset))

        if (sourceEvent !== null) {
            this.options.onZoom?.(newX.domain() as [number, number], event)
        }
    }
}
