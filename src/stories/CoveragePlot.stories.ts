import type { Meta, StoryObj } from '@storybook/vue3'
import CoveragePlot from '../components/CoveragePlot.vue'
import { SAMPLE_SEQUENCE, SAMPLE_PEPTIDES } from './sampleData'

const meta: Meta<typeof CoveragePlot> = {
    title: 'Components/CoveragePlot',
    component: CoveragePlot,
    tags: ['autodocs'],
    argTypes: {
        showXAxis:          { control: 'boolean' },
        modificationMarker: { control: 'select', options: ['circle', 'line', 'star'] },
        modificationColor:  { control: 'color' },
        peptideCap:         { control: 'select', options: ['square', 'round'] },
    },
}

export default meta
type Story = StoryObj<typeof CoveragePlot>

export const Default: Story = {
    args: {
        sequence:  SAMPLE_SEQUENCE,
        items:  SAMPLE_PEPTIDES,
        showXAxis: false,
    },
}

export const WithXAxis: Story = {
    args: {
        sequence:  SAMPLE_SEQUENCE,
        items:  SAMPLE_PEPTIDES,
        showXAxis: true,
    },
}

export const StarMarker: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        items:           SAMPLE_PEPTIDES,
        showXAxis:          false,
        modificationMarker: 'star',
        modificationColor:  '#e63946',
    },
}

export const LineMarker: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        items:           SAMPLE_PEPTIDES,
        showXAxis:          false,
        modificationMarker: 'line',
        modificationColor:  '#2a9d8f',
    },
}

export const ColorByProjectFrequency: Story = {
    args: {
        sequence:     SAMPLE_SEQUENCE,
        items:     SAMPLE_PEPTIDES,
        showXAxis:    false,
        colorByField: 'project_frequency',
    },
}

export const ColorByCategoricalField: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        items:              SAMPLE_PEPTIDES.map((p, i) => ({ ...p, matched: i % 2 === 0 })),
        showXAxis:          false,
        colorByField:       'matched',
        colorByFieldColors: { true: '#1b5e20', false: '#b7d9b9' },
    },
}

export const RoundedCaps: Story = {
    args: {
        sequence:   SAMPLE_SEQUENCE,
        items:   SAMPLE_PEPTIDES,
        showXAxis:  false,
        peptideCap: 'round',
    },
}
