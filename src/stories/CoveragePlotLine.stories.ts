import type { Meta, StoryObj } from '@storybook/vue3'
import CoveragePlotLine from '../components/CoveragePlotLine.vue'
import { SAMPLE_SEQUENCE, SAMPLE_PEPTIDES } from './sampleData'

const meta: Meta<typeof CoveragePlotLine> = {
    title: 'Components/CoveragePlotLine',
    component: CoveragePlotLine,
    tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof CoveragePlotLine>

export const Default: Story = {
    args: {
        sequence: SAMPLE_SEQUENCE,
        peptides: SAMPLE_PEPTIDES,
    },
}
