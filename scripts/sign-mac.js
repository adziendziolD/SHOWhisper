// A hyphen in a developer's certificate name can accidentally match the
// ad-hoc selector. Preserve the literal selector for the signing tool.
const { signAsync } = require('@electron/osx-sign')

module.exports = (options, packager) => {
  if (packager.platformSpecificBuildOptions.identity !== '-') return signAsync(options)
  return signAsync({ ...options, identity: '-', identityValidation: false, preEmbedProvisioningProfile: false })
}
