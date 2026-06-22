import type { Meta, StoryObj } from '@storybook/vue3'
import SequenceAxis from '../components/SequenceAxis.vue'
import { SAMPLE_SEQUENCE } from './sampleData'

const meta: Meta<typeof SequenceAxis> = {
    title: 'Components/SequenceAxis',
    component: SequenceAxis,
    tags: ['autodocs'],
    argTypes: {
        sequence:       { control: 'text' },
        sequenceLength: { control: 'number' },
        xAxisLabel:     { control: 'text' },
        showCompass:    { control: 'boolean' },
    },
}

export default meta
type Story = StoryObj<typeof SequenceAxis>

export const WithProteinSequence: Story = {
    args: {
        sequence:    SAMPLE_SEQUENCE,
        xAxisLabel:  'Protein sequence position',
        showCompass: true,
    },
}

export const PositionAxisOnly: Story = {
    args: {
        sequence:       null,
        sequenceLength: 500,
        xAxisLabel:     'Position',
        showCompass:    true,
    },
}

export const NoCompass: Story = {
    args: {
        sequence:    SAMPLE_SEQUENCE,
        xAxisLabel:  'Position',
        showCompass: false,
    },
}
