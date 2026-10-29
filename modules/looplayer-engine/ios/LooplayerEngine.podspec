require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'LooplayerEngine'
  s.version        = package['version']
  s.summary        = 'Looplayer native 5-track render engine'
  s.description    = 'AVFoundation composite renderer for the Looplayer composition manifest.'
  s.author         = 'moonpond'
  s.homepage       = 'https://github.com/shortformstudio/looplayer'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.source_files   = '**/*.{h,m,swift}'
  s.dependency     'ExpoModulesCore'
end
