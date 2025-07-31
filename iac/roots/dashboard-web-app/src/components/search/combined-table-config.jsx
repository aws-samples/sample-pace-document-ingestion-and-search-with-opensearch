// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import React from 'react';
import { CollectionPreferences } from '@cloudscape-design/components';
import { addColumnSortLabels } from '../../common/labels';

export const COLUMN_DEFINITIONS = addColumnSortLabels([
  {
    id: 'text',
    sortingField: 'Text',
    header: 'Text',
    cell: item => item.text,
    minWidth: 250,
  },
  {
    id: 'single',
    sortingField: 'Single Vector',
    header: 'Single Vector',
    cell: item => item.single,
    minWidth: 250,
  },
  {
    id: 'multi',
    sortingField: 'Multi Vector',
    header: 'Multi Vector',
    cell: item => item.multi,
    minWidth: 250,
  },
  {
    id: 'hybrid',
    sortingField: 'Hybrid',
    header: 'Hybrid',
    cell: item => item.hybrid,
    minWidth: 250,
  }
]);

const VISIBLE_CONTENT_OPTIONS = [
  {
    label: 'Mapping properties',
    options: [
      { id: 'text', label: 'Text', editable: true },
      { id: 'single', label: 'Single Vector', editable: true },
      { id: 'multi', label: 'Multi Vector', editable: true },
      { id: 'hybrid', label: 'Hybrid', editable: true }
    ],
  },
];

export const PAGE_SIZE_OPTIONS = [
  { value: 10, label: '10 Rows' },
  { value: 25, label: '25 Rows' },
  { value: 50, label: '50 Rows' }
];

export const DEFAULT_PREFERENCES = {
  pageSize: 10,
  visibleContent: [ 'text', 'single', 'multi', 'hybrid'],
  wrapLines: true,
};

export const FILTERING_PROPERTIES = [
  {
    propertyLabel: 'Score',
    key: 'score',
    groupValuesLabel: 'Score values',
    operators: [':', '!:', '=', '!='],
  },
  {
    propertyLabel: 'File',
    key: 'file',
    groupValuesLabel: 'File values',
    operators: [':', '!:', '=', '!='],
  },
  {
    propertyLabel: 'Chunk',
    key: 'chunk',
    groupValuesLabel: 'Chunk values',
    operators: [':', '!:', '=', '!='],
  },
  {
    propertyLabel: 'Content',
    key: 'content',
    groupValuesLabel: 'Content values',
    operators: [':', '!:', '=', '!='],
  }
];

export const PROPERTY_FILTERING_I18N_CONSTANTS = {
  filteringAriaLabel: 'your choice',
  dismissAriaLabel: 'Dismiss',

  filteringPlaceholder: 'Search',
  groupValuesText: 'Values',
  groupPropertiesText: 'Properties',
  operatorsText: 'Operators',

  operationAndText: 'and',
  operationOrText: 'or',

  operatorLessText: 'Less than',
  operatorLessOrEqualText: 'Less than or equal',
  operatorGreaterText: 'Greater than',
  operatorGreaterOrEqualText: 'Greater than or equal',
  operatorContainsText: 'Contains',
  operatorDoesNotContainText: 'Does not contain',
  operatorEqualsText: 'Equals',
  operatorDoesNotEqualText: 'Does not equal',

  editTokenHeader: 'Edit filter',
  propertyText: 'Property',
  operatorText: 'Operator',
  valueText: 'Value',
  cancelActionText: 'Cancel',
  applyActionText: 'Apply',
  allPropertiesLabel: 'All properties',

  tokenLimitShowMore: 'Show more',
  tokenLimitShowFewer: 'Show fewer',
  clearFiltersText: 'Clear filters',
  removeTokenButtonAriaLabel: () => 'Remove token',
  enteredTextLabel: text => `Use: "${text}"`,
};

export const Preferences = ({
                              preferences,
                              setPreferences,
                              disabled,
                              pageSizeOptions = PAGE_SIZE_OPTIONS,
                              visibleContentOptions = VISIBLE_CONTENT_OPTIONS,
                            }) => (
    <CollectionPreferences
        title="Preferences"
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        disabled={disabled}
        preferences={preferences}
        onConfirm={({ detail }) => setPreferences(detail)}
        pageSizePreference={{
          title: 'Page size',
          options: pageSizeOptions,
        }}
        wrapLinesPreference={{
          label: 'Wrap lines',
          description: 'Check to see all the text and wrap the lines',
        }}
        visibleContentPreference={{
          title: 'Select visible columns',
          options: visibleContentOptions,
        }}
    />
);
