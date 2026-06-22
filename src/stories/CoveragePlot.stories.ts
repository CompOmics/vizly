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
