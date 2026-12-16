import {
  createAll,
  Button,
  Checkboxes,
  ErrorSummary,
  FileUpload,
  Radios,
  ServiceNavigation,
  SkipLink
} from 'govuk-frontend'
import cookies from './cookies.js'
import './v101-loading.js'

cookies.init()

createAll(Button)
createAll(Checkboxes)
createAll(ErrorSummary)
createAll(FileUpload)
createAll(Radios)
createAll(ServiceNavigation)
createAll(SkipLink)
