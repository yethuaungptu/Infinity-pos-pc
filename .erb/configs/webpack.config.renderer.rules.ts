import webpack from 'webpack';

export const rendererModuleRules: webpack.RuleSetRule[] = [
  {
    test: /\.s?(c|a)ss$/,
    use: [
      'style-loader',
      {
        loader: 'css-loader',
        options: {
          modules: true,
          sourceMap: true,
          importLoaders: 1,
        },
      },
      'sass-loader',
    ],
    include: /\.module\.s?(c|a)ss$/,
  },
  {
    test: /\.s?css$/,
    use: ['style-loader', 'css-loader', 'sass-loader', 'postcss-loader'],
    exclude: /\.module\.s?(c|a)ss$/,
  },
  {
    test: /\.(woff|woff2|eot|ttf|otf)$/i,
    type: 'asset/resource',
  },
  {
    test: /\.(png|jpg|jpeg|gif)$/i,
    type: 'asset/resource',
  },
  {
    test: /\.svg$/,
    use: [
      {
        loader: '@svgr/webpack',
        options: {
          prettier: false,
          svgo: false,
          svgoConfig: {
            plugins: [{ removeViewBox: false }],
          },
          titleProp: true,
          ref: true,
        },
      },
      'file-loader',
    ],
  },
];
