import type { Meta, StoryObj } from '@storybook/vue3'
import CoveragePlotGrouped from '../components/CoveragePlotGrouped.vue'
import { SAMPLE_SEQUENCE, SAMPLE_PEPTIDES } from './sampleData'

const meta: Meta<typeof CoveragePlotGrouped> = {
    title: 'Components/CoveragePlotGrouped',
    component: CoveragePlotGrouped,
    tags: ['autodocs'],
    argTypes: {
        showXAxis:  { control: 'boolean' },
        peptideCap: { control: 'select', options: ['square', 'round'] },
    },
}

export default meta
type Story = StoryObj<typeof CoveragePlotGrouped>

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

export const RoundedCaps: Story = {
    args: {
        sequence:   SAMPLE_SEQUENCE,
        items:   SAMPLE_PEPTIDES,
        showXAxis:  false,
        peptideCap: 'round',
    },
}
